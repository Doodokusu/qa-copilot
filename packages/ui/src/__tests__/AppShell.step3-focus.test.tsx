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
    expect(screen.queryByRole('button', { name: 'Oturum Özeti' })).toBeNull();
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
    expect(screen.getByRole('button', { name: 'Oturum Özeti' })).toBeInTheDocument();

    await user.click(hide);
    expect(screen.queryByRole('heading', { name: 'Neler yaşandı' })).toBeNull();
  });

  it('gizlilik durumu katlanmaz: Paylaşılacaklar kontrolün yapılıp yapılmadığını kapalı bölüm olmadan söyler', async () => {
    await openStep3();
    expect(screen.getByRole('region', { name: 'Paylaşılacaklar' })).toHaveTextContent('Gizlilik kontrolü yapılmadı');
  });
});

describe('Adım 3 odaklı düzen: biçim ve yazım tonu katlanır (A2)', () => {
  it('varsayılan kapalıdır ama seçili biçim ve ton satırda yazar', async () => {
    await openStep3();
    const toggle = screen.getByRole('button', { name: 'Biçim ve tonu değiştir' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('tablist', { name: 'Görünüm biçimi' })).toBeNull();
    expect(screen.queryByRole('group', { name: 'Yazım tonu' })).toBeNull();
    expect(screen.getByText('Markdown, standart ton')).toBeInTheDocument();
    // Kapalıyken rapor gövdesi yine düzenlenebilir önizlemedir
    expect(screen.getByLabelText('Gerçekleşen')).toBeInTheDocument();
  });

  it('açınca sekmeler ve ton görünür; seçim kapatınca satırda yazar', async () => {
    const user = await openStep3();
    await user.click(screen.getByRole('button', { name: 'Biçim ve tonu değiştir' }));
    const close = screen.getByRole('button', { name: 'Biçim ve tonu kapat' });
    expect(close).toHaveAttribute('aria-expanded', 'true');
    expect(document.getElementById(close.getAttribute('aria-controls')!)).not.toBeNull();
    // Sekmeler açıkken panel ilişkisi tamdır
    const tab = screen.getByRole('tab', { name: 'JSON' });
    await user.click(tab);
    expect(screen.getByRole('tabpanel')).toHaveAttribute('aria-labelledby', tab.id);
    await user.click(within(screen.getByRole('group', { name: 'Yazım tonu' })).getByRole('button', { name: 'Kısa' }));
    await user.click(close);
    expect(screen.queryByRole('tablist', { name: 'Görünüm biçimi' })).toBeNull();
    expect(screen.getByText('JSON, kısa ton')).toBeInTheDocument();
    // Panel kapalıyken var olmayan sekmeye işaret eden tabpanel kalmaz
    expect(screen.queryByRole('tabpanel')).toBeNull();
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
