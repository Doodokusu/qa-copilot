// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppShell } from '../AppShell.js';
import { DEFAULT_UI_PREFERENCES, type HostBridge, type UiPreferences } from '../host-bridge.js';

afterEach(cleanup);

function makeWebBridge(opts: { prefs?: Partial<UiPreferences>; copyResult?: boolean } = {}) {
  let savedPrefs: UiPreferences = { ...DEFAULT_UI_PREFERENCES, ...opts.prefs };
  const copyText = vi.fn().mockResolvedValue(opts.copyResult ?? true);
  const downloadBinary = vi.fn();
  const savePreferences = vi.fn((next: UiPreferences) => {
    savedPrefs = next;
  });

  const bridge: HostBridge = {
    mode: 'web',
    copyText,
    downloadBinary,
    loadPreferences: () => savedPrefs,
    savePreferences,
  };
  return { bridge, copyText, downloadBinary, savePreferences };
}

describe('AppShell — 3 adımlı uçtan uca akış ve güvenlik sözleşmesi', () => {
  it('ilk açılışta Teknik Çalışma Tezgâhı başlığı, kanıt alanı ve örnek vaka düğmesini gösterir', () => {
    const { bridge } = makeWebBridge();
    render(<AppShell bridge={bridge} />);
    expect(screen.getByRole('heading', { name: 'Yeni bulgu kaydı oluştur' })).toBeInTheDocument();
    expect(screen.getByText('1. Yakala · 2. Gizliliği kontrol et · 3. Paylaş')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Örnek vakayla dene' })).toBeInTheDocument();
  });

  it('Adım 1: tam satır tıklaması checkbox’ı tersler; içindeki İncele düğmesi seçimi bozmaz', async () => {
    const { bridge } = makeWebBridge();
    render(<AppShell bridge={bridge} />);
    await userEvent.click(screen.getByRole('button', { name: 'Örnek vakayla dene' }));

    const errorsChk = screen.getByRole('checkbox', { name: /Ağ & Console Hataları/ });
    expect(errorsChk).toBeChecked();

    // Satırdaki "İncele" düğmesine basınca detay açılır ama checkbox işareti değişmez
    await userEvent.click(screen.getByRole('button', { name: 'Ağ ve konsol hatalarını incele' }));
    expect(errorsChk).toBeChecked();
    expect(screen.getByRole('button', { name: 'Ağ ve konsol hatalarını gizle' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );

    // Satırın açıklama metnine tıklayınca tam satır checkbox hedefi çalışır
    await userEvent.click(screen.getByText(/hata yakalandı/));
    expect(errorsChk).not.toBeChecked();
    await userEvent.click(screen.getByText(/hata yakalandı/));
    expect(errorsChk).toBeChecked();
  });

  it('Adım 2 → Adım 3: yerel PII maskeleme ham veriyi gizler, varsayılan araç-agnostik akış Jira’yı gizli tutar ve .zip/kopyalama çalışır', async () => {
    const { bridge, copyText, downloadBinary } = makeWebBridge();
    render(<AppShell bridge={bridge} />);
    await userEvent.click(screen.getByRole('button', { name: 'Örnek vakayla dene' }));

    // Adım 2: Kontrol Et (alt çubuktaki tek birincil CTA)
    await userEvent.click(within(screen.getByRole('contentinfo')).getByRole('button', { name: /Kontrol Et/ }));
    expect(screen.getByRole('heading', { name: 'Temizlenen hassas verileri kontrol et' })).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('10000000146');
    expect(document.body.textContent).not.toContain('ahmet.ornek@test.internal');
    expect(document.body.textContent).toContain('[REDACTED:EMAIL_1]');

    // ? ipucu açılıp Escape ile kapanır
    const tipBtn = screen.getByRole('button', { name: 'Yerel gizlilik kontrolü hakkında' });
    await userEvent.click(tipBtn);
    expect(screen.getByRole('tooltip')).toBeVisible();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('tooltip')).toBeNull();

    // Adım 3: Bulgu Kaydı (Jira varsayılan kapalı)
    await userEvent.click(screen.getByRole('button', { name: /Bulgu Kaydını Hazırla/ }));
    expect(screen.getByRole('heading', { name: 'Bulgu kaydın hazır' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Jira'ya Aktar/ })).toBeNull();

    // Markdown ve JSON görünümü geçişi + kopyalama + .zip indirme
    await userEvent.click(screen.getByRole('button', { name: 'Markdown' }));
    await userEvent.click(screen.getByRole('button', { name: /Raporu Kopyala/ }));
    expect(copyText).toHaveBeenCalledTimes(1);
    expect(copyText.mock.calls[0]![0]).not.toContain('10000000146');

    await userEvent.click(screen.getByRole('button', { name: /\.zip İndir/ }));
    expect(downloadBinary).toHaveBeenCalledWith(
      expect.stringMatching(/^qa-evidence-.*\.zip$/),
      expect.any(Uint8Array),
      'application/zip',
    );
  });

  it('copyText başarısızsa "Kopyalandı" demez ve satır içi uyarı gösterir', async () => {
    const { bridge } = makeWebBridge({ copyResult: false });
    render(<AppShell bridge={bridge} />);
    await userEvent.click(screen.getByRole('button', { name: 'Örnek vakayla dene' }));
    await userEvent.click(screen.getByRole('button', { name: /Bulgu Kaydı/ }));

    await userEvent.click(screen.getByRole('button', { name: /Raporu Kopyala/ }));
    expect(screen.getByRole('alert')).toHaveTextContent('Panoya kopyalanamadı');
    expect(screen.queryByRole('button', { name: 'Kopyalandı' })).toBeNull();
  });

  it('Ayarlar’dan Jira aktarımı açılınca Adım 3’te Jira’ya Aktar geçişi belirir', async () => {
    const { bridge } = makeWebBridge();
    render(<AppShell bridge={bridge} />);
    await userEvent.click(screen.getByRole('button', { name: 'Örnek vakayla dene' }));
    await userEvent.click(screen.getByRole('button', { name: /Bulgu Kaydı/ }));

    expect(screen.queryByRole('button', { name: /Jira'ya Aktar/ })).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: 'Ayarlar' }));
    await userEvent.click(screen.getByRole('switch', { name: 'Bulgu ekranında Jira aktarımını göster' }));
    await userEvent.click(screen.getByRole('button', { name: /Teste Dön/ }));

    expect(screen.getByRole('button', { name: /Jira'ya Aktar/ })).toBeInTheDocument();

    // Stepper tamamlanan adımlarda ekran okuyucu metni taşır
    const nav = screen.getByRole('navigation', { name: 'Bulgu kaydı adımları' });
    expect(within(nav).getByRole('button', { name: /Yakala.*tamamlandı/ })).toBeInTheDocument();
  });
});
