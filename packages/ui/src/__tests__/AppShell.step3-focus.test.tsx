// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppShell } from '../AppShell.js';
import { DEFAULT_UI_PREFERENCES, type HostBridge } from '../host-bridge.js';
import { createSampleEvidenceBundle } from '../sample-data.js';

afterEach(cleanup);

function makeBridge(): HostBridge {
  return {
    mode: 'web',
    copyText: vi.fn().mockResolvedValue(true),
    downloadBinary: vi.fn(),
    loadPreferences: () => DEFAULT_UI_PREFERENCES,
    savePreferences: vi.fn(),
  };
}

async function openStep3() {
  const user = userEvent.setup();
  render(<AppShell bridge={makeBridge()} initialBundle={createSampleEvidenceBundle()} />);
  const nav = screen.getByRole('navigation', { name: 'Bulgu kaydı adımları' });
  await user.click(within(nav).getByRole('button', { name: /Bulgu Kaydı/ }));
  return user;
}

/**
 * Adım 3 odaklı düzen (docs: Adım 3 düzen prototipleri, yön A): rapor önde; kanıt kartı, zaman çizgisi ve
 * keşif oturumu özeti tek bir "Kanıt ve zaman çizgisi" satırının arkasında, varsayılan kapalı.
 */
describe('Adım 3 odaklı düzen: kanıt ve zaman çizgisi katlanır', () => {
  it('varsayılan kapalıdır: rapor görünür, zaman çizgisi ve oturum özeti DOM\'da yoktur', async () => {
    await openStep3();
    expect(screen.getByLabelText('Gerçekleşen')).toBeInTheDocument();
    const toggle = screen.getByRole('button', { name: 'Kanıtı göster' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('heading', { name: 'Neler yaşandı' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Oturum özeti' })).toBeNull();
  });

  it('kapalıyken ne olduğunu söyler: olay sayısı satırda görünür', async () => {
    await openStep3();
    const section = screen.getByRole('region', { name: 'Kanıt ve zaman çizgisi' });
    expect(section).toHaveTextContent(/\d+ olay/);
  });

  it('"Kanıtı göster" kanıt kartını, zaman çizgisini ve oturum özetini açar; yeniden basınca kapanır', async () => {
    const user = await openStep3();
    await user.click(screen.getByRole('button', { name: 'Kanıtı göster' }));
    const hide = screen.getByRole('button', { name: 'Kanıtı gizle' });
    expect(hide).toHaveAttribute('aria-expanded', 'true');
    const panel = document.getElementById(hide.getAttribute('aria-controls')!);
    expect(panel).not.toBeNull();
    expect(screen.getByRole('heading', { name: 'Neler yaşandı' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Oturum özeti' })).toBeInTheDocument();

    // P5: Başlık, Kanıt, Neler yaşandı ve Oturum özeti tek bir kapsayıcı kartta durur (iç içe/kopuk .qc-card yok)
    const section = screen.getByRole('region', { name: 'Kanıt ve zaman çizgisi' });
    expect(section).toHaveClass('qc-card');
    expect(section.contains(panel)).toBe(true);
    expect(panel!.querySelectorAll('.qc-card')).toHaveLength(0);
    expect(screen.getByRole('heading', { name: 'Kanıt' }).tagName).toBe('H3');
    expect(screen.getByRole('heading', { name: 'Neler yaşandı' }).tagName).toBe('H3');

    await user.click(hide);
    expect(screen.queryByRole('heading', { name: 'Neler yaşandı' })).toBeNull();
  });

  it('gizlilik durumu katlanmaz: kontrol yapılmadıysa uyarı kapalı bölüm olmadan görünür, Paylaşılacaklar yinelemez', async () => {
    await openStep3();
    const alert = screen.getAllByRole('status').find((el) => /Gizlilik kontrolü yapılmadı/.test(el.textContent ?? ''));
    expect(alert).toBeDefined();
    expect(alert!.closest('[hidden]')).toBeNull();
    expect(screen.getByRole('region', { name: 'Paylaşılacaklar' })).not.toHaveTextContent('Gizlilik kontrolü yapılmadı');
  });
});

describe('Adım 3 odaklı düzen: biçim ve yazım tonu katlanır (A2)', () => {
  it('varsayılan kapalıdır ama neyin hangi biçimde kopyalanacağını ve tonu satırda yazar', async () => {
    await openStep3();
    const toggle = screen.getByRole('button', { name: 'Biçim ve tonu değiştir' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('group', { name: 'Kopyalama biçimi' })).toBeNull();
    expect(screen.queryByRole('group', { name: 'Yazım tonu' })).toBeNull();
    expect(screen.getByText('Markdown olarak kopyalanır, standart ton')).toBeInTheDocument();
    // Kapalıyken rapor gövdesi yine düzenlenebilir önizlemedir
    expect(screen.getByLabelText('Gerçekleşen')).toBeInTheDocument();
  });

  it('açınca kopyalama biçimi ve ton görünür; seçim kapatınca satırda yazar', async () => {
    const user = await openStep3();
    await user.click(screen.getByRole('button', { name: 'Biçim ve tonu değiştir' }));
    const close = screen.getByRole('button', { name: 'Biçim ve tonu kapat' });
    expect(close).toHaveAttribute('aria-expanded', 'true');
    expect(document.getElementById(close.getAttribute('aria-controls')!)).not.toBeNull();
    const format = screen.getByRole('group', { name: 'Kopyalama biçimi' });
    expect(within(format).getByRole('button', { name: 'Markdown' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(within(format).getByRole('button', { name: 'JSON' }));
    expect(within(format).getByRole('button', { name: 'JSON' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(within(screen.getByRole('group', { name: 'Yazım tonu' })).getByRole('button', { name: 'Kısa' }));
    await user.click(close);
    expect(screen.queryByRole('group', { name: 'Kopyalama biçimi' })).toBeNull();
    expect(screen.getByText('JSON olarak kopyalanır, kısa ton')).toBeInTheDocument();
  });
});

describe('Adım 3: görünüm ile kopyalama biçimi ayrıdır (Temel 1: seçim yazılan alanı gizlemez)', () => {
  it('sekme yoktur; biçim değişince düzenleme alanları yerinde kalır ve alt çubuk o biçimi kopyalar', async () => {
    const user = await openStep3();
    await user.click(screen.getByRole('button', { name: 'Biçim ve tonu değiştir' }));
    expect(screen.queryByRole('tablist')).toBeNull();
    expect(screen.queryByRole('tab')).toBeNull();
    for (const name of ['Düz metin', 'JSON', 'Markdown']) {
      await user.click(within(screen.getByRole('group', { name: 'Kopyalama biçimi' })).getByRole('button', { name }));
      expect(screen.getByLabelText('Beklenen'), `${name}: Beklenen`).toBeInTheDocument();
      expect(screen.getByLabelText('Gerçekleşen'), `${name}: Gerçekleşen`).toBeInTheDocument();
    }
    await user.click(within(screen.getByRole('group', { name: 'Kopyalama biçimi' })).getByRole('button', { name: 'JSON' }));
    expect(screen.getByRole('button', { name: /JSON kopyala/ })).toBeInTheDocument();
  });

  it('ham metin istenince ayrı açılır: seçili biçimin kopyalanacak metnini salt okunur gösterir', async () => {
    const user = await openStep3();
    await user.click(screen.getByRole('button', { name: 'Biçim ve tonu değiştir' }));
    await user.click(within(screen.getByRole('group', { name: 'Kopyalama biçimi' })).getByRole('button', { name: 'JSON' }));
    const show = screen.getByRole('button', { name: 'Kopyalanacak metni göster' });
    expect(show).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('region', { name: 'Kopyalanacak metin' })).toBeNull();
    await user.click(show);
    const raw = screen.getByRole('region', { name: 'Kopyalanacak metin' });
    expect(raw).toHaveTextContent('"title"');
    expect(screen.getByRole('button', { name: 'Kopyalanacak metni gizle' })).toHaveAttribute('aria-expanded', 'true');
    // Ham metin açıkken de düzenleme yüzeyi yerindedir
    expect(screen.getByLabelText('Gerçekleşen')).toBeInTheDocument();
  });
});

describe('Adım 3 odaklı düzen: Paylaşılacaklar kısa (A3)', () => {
  it('tek "Değiştir" vardır ve kapsam seçimine (Adım 1) götürür', async () => {
    const user = await openStep3();
    const summary = screen.getByRole('region', { name: 'Paylaşılacaklar' });
    const edits = within(summary).getAllByRole('button');
    expect(edits).toHaveLength(1);
    expect(edits[0]).toHaveAccessibleName('Paylaşılacakları değiştir');
    await user.click(edits[0]!);
    const nav = screen.getByRole('navigation', { name: 'Bulgu kaydı adımları' });
    expect(within(nav).getByRole('button', { name: /Yakala/ })).toHaveAttribute('aria-current', 'step');
  });

  it('gidecek her şeyi bir liste olarak söyler: hatalar, adımlar, adres', async () => {
    await openStep3();
    const summary = screen.getByRole('region', { name: 'Paylaşılacaklar' });
    const items = within(summary).getAllByRole('listitem').map((li) => li.textContent);
    expect(items).toEqual(expect.arrayContaining(['Görsel yok', '1 ağ, 1 konsol hatası', '3 adım']));
    expect(summary).toHaveTextContent('Sayfa adresi: https://shop.test.internal/checkout');
  });
});

describe('Adım 3 odaklı düzen: rapor kartı sıkı (A4)', () => {
  it('alan durumu (otomatik / düzenlendi) ayrı satır değil, etiketle aynı satırdadır ve alanı hâlâ tanımlar', async () => {
    await openStep3();
    for (const [metaId, fieldLabel] of [
      ['draft-title-meta', 'Bulgu başlığı'],
      ['draft-expected-meta', 'Beklenen'],
      ['draft-actual-meta', 'Gerçekleşen'],
    ] as const) {
      const meta = document.getElementById(metaId)!;
      const label = screen.getByText(fieldLabel, { selector: 'label' });
      expect(meta.parentElement!.contains(label), `${fieldLabel}: durum etiket satırında`).toBe(true);
      // Baş satır yalnız etiket + durum taşır; giriş kutusu altında kalır (durum için ayrı satır yok)
      expect(meta.parentElement!.contains(screen.getByLabelText(fieldLabel)), `${fieldLabel}: kutu baş satırda değil`).toBe(false);
      expect(screen.getByLabelText(fieldLabel)).toHaveAttribute('aria-describedby', metaId);
      expect(meta).toHaveTextContent('otomatik');
    }
  });

  it('önizleme bulgu türünü tekrar etmez (hemen üstteki seçimde var); maskeleme sayısı kalır', async () => {
    await openStep3();
    // Yalnız rapor kartı (geniş ekrandaki yan özet ayrı bir sütundur)
    const report = document.querySelector('.qc-report') as HTMLElement;
    const repeated = within(report).queryAllByText('Fonksiyonel Bulgu').filter((el) => el.tagName !== 'OPTION');
    expect(repeated).toHaveLength(0);
    expect(screen.getByText(/\d+ veri maskelendi/)).toBeInTheDocument();
  });
});
