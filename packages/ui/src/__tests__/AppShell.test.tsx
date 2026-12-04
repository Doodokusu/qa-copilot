// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppShell } from '../AppShell.js';
import {
  DEFAULT_UI_PREFERENCES,
  type HostBridge,
  type LiveSessionSnapshot,
  type UiPreferences,
} from '../host-bridge.js';
import { createSampleEvidenceBundle } from '../sample-data.js';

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
    await userEvent.click(screen.getByRole('tab', { name: 'Markdown' }));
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

describe('AppShell — eklenti: canlı kayıt, sekme bağlamı ve yakalama sonrası uyarı', () => {
  const IMG =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
  const live = (over: Partial<LiveSessionSnapshot> = {}): LiveSessionSnapshot => ({
    recording: true,
    tabTitle: 'Mağaza',
    tabUrl: 'https://shop.test/odeme',
    stepsCount: 2,
    errorsCount: 1,
    noiseFilteredCount: 0,
    startedAt: '2026-12-04T10:00:00.000Z',
    ...over,
  });

  function makeExtensionBridge(
    initial: LiveSessionSnapshot,
    afterCapture?: LiveSessionSnapshot,
    customBundle?: import('@qa-copilot/core').EvidenceBundle,
  ) {
    let captured = false;
    let bugListener: ((b: import('@qa-copilot/core').EvidenceBundle) => void) | null = null;
    const base = makeWebBridge().bridge;
    const focusRecordedTab = vi.fn().mockResolvedValue(undefined);
    const bridge: HostBridge = {
      ...base,
      mode: 'extension',
      getSessionState: vi.fn(async () => (captured && afterCapture ? afterCapture : initial)),
      startSession: vi.fn(async () => initial),
      stopSession: vi.fn(async () => ({ ...initial, recording: false })),
      captureBugNow: vi.fn(async () => {
        captured = true;
        return customBundle ?? createSampleEvidenceBundle(IMG);
      }),
      loadPendingBundle: vi.fn(async () => null),
      clearPendingBundle: vi.fn(async () => undefined),
      subscribeSessionUpdates: () => () => {},
      subscribeBugCaptured: (fn) => {
        bugListener = fn;
        return () => {
          bugListener = null;
        };
      },
      focusRecordedTab,
    };
    return {
      bridge,
      focusRecordedTab,
      emitBugCaptured: (b: import('@qa-copilot/core').EvidenceBundle) => {
        captured = true;
        bugListener?.(b);
      },
    };
  }

  it('kayıtlı sekme arka plandayken "Sekmeye dön" köprüyü çağırır', async () => {
    const { bridge, focusRecordedTab } = makeExtensionBridge(live({ tabContext: 'background' }));
    render(<AppShell bridge={bridge} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Sekmeye dön' }));
    expect(focusRecordedTab).toHaveBeenCalledTimes(1);
  });

  it('yakalama sonrası ekran görüntüsü alınamadıysa neden Adım 1’de satır içi görünür kalır', async () => {
    const { bridge } = makeExtensionBridge(live(), live({ screenshotIssue: 'background-tab' }));
    render(<AppShell bridge={bridge} />);
    await userEvent.click(await screen.findByRole('button', { name: /Bulgu yakala/ }));
    expect(await screen.findByText('Ekran görüntüsü alınamadı; sekme arka planda.')).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Bulgu kaydı adımları' })).toBeInTheDocument();
  });

  it('sorun yoksa yakalama sonrası uyarı çıkmaz', async () => {
    const { bridge } = makeExtensionBridge(live(), live());
    render(<AppShell bridge={bridge} />);
    await userEvent.click(await screen.findByRole('button', { name: /Bulgu yakala/ }));
    await screen.findByRole('navigation', { name: 'Bulgu kaydı adımları' });
    expect(screen.queryByText(/Ekran görüntüsü alınamadı/)).toBeNull();
  });

  it('klavye kısayolu (BUG_CAPTURED yayını) yolunda da ekran görüntüsü uyarısı Adım 1’de görünür', async () => {
    const { bridge, emitBugCaptured } = makeExtensionBridge(
      live({ tabContext: 'background' }),
      live({ tabContext: 'background', screenshotIssue: 'background-tab' }),
    );
    render(<AppShell bridge={bridge} />);
    await screen.findByRole('button', { name: /Bulgu yakala/ });

    const bundle = { ...createSampleEvidenceBundle(IMG), id: 'shortcut-bundle-1', files: [] };
    emitBugCaptured(bundle);

    expect(await screen.findByText('Ekran görüntüsü alınamadı; sekme arka planda.')).toBeInTheDocument();
    expect(screen.getByText(/ekran görüntüsü yok/i)).toBeInTheDocument();
  });

  it('aynı yakalama paketi hem düğme yanıtı hem geç BUG_CAPTURED yayınıyla gelirse satır içi uyarı silinmez', async () => {
    const sharedBundle = { ...createSampleEvidenceBundle(IMG), id: 'race-bundle-1', files: [] };
    const { bridge, emitBugCaptured } = makeExtensionBridge(
      live({ tabContext: 'background' }),
      live({ tabContext: 'background', screenshotIssue: 'background-tab' }),
      sharedBundle,
    );

    render(<AppShell bridge={bridge} />);
    await userEvent.click(await screen.findByRole('button', { name: /Bulgu yakala/ }));
    expect(await screen.findByText('Ekran görüntüsü alınamadı; sekme arka planda.')).toBeInTheDocument();

    // Geç gelen aynı ID'li yayın resetDraftOverrides ile uyarıyı silmemeli
    emitBugCaptured(sharedBundle);
    expect(screen.getByText('Ekran görüntüsü alınamadı; sekme arka planda.')).toBeInTheDocument();
  });
});
