// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppShell } from '../AppShell.js';
import { DEFAULT_UI_PREFERENCES, type HostBridge } from '../host-bridge.js';
import { createSampleEvidenceBundle } from '../sample-data.js';

afterEach(cleanup);

function makeBridge(extra: Partial<HostBridge> = {}): HostBridge {
  return {
    mode: 'web',
    copyText: vi.fn().mockResolvedValue(true),
    downloadBinary: vi.fn(),
    loadPreferences: () => DEFAULT_UI_PREFERENCES,
    savePreferences: vi.fn(),
    ...extra,
  };
}

const nav = () => screen.getByRole('navigation', { name: 'Bulgu kaydı adımları' });
const stepBtn = (name: RegExp) => within(nav()).getByRole('button', { name });
const newRecordBtn = () => screen.getByRole('button', { name: 'Yeni Kayıt' });
const confirmDialog = () => screen.getByRole('alertdialog', { name: /Yeni kayıt başlatılsın mı/ });

describe('Yeni Kayıt: geri alınamaz silme onay ister (T2)', () => {
  it('düğme tek başına hiçbir şey silmez: onay açılır, paket ve saklanan bulgu yerinde kalır', async () => {
    const clearPendingBundle = vi.fn(async () => undefined);
    render(<AppShell bridge={makeBridge({ clearPendingBundle })} initialBundle={createSampleEvidenceBundle()} />);
    await userEvent.click(newRecordBtn());

    const dialog = confirmDialog();
    expect(dialog).toHaveTextContent('geri alınamaz');
    expect(clearPendingBundle).not.toHaveBeenCalled();
    expect(nav()).toBeInTheDocument(); // paket hâlâ açık
    // Odak güvenli seçenekte: yanlışlıkla Enter/Boşluk silmez
    expect(within(dialog).getByRole('button', { name: 'Vazgeç' })).toHaveFocus();
  });

  it('Vazgeç: kayıt korunur, odak Yeni Kayıt düğmesine döner', async () => {
    const clearPendingBundle = vi.fn(async () => undefined);
    render(<AppShell bridge={makeBridge({ clearPendingBundle })} initialBundle={createSampleEvidenceBundle()} />);
    await userEvent.click(newRecordBtn());
    await userEvent.click(within(confirmDialog()).getByRole('button', { name: 'Vazgeç' }));

    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(nav()).toBeInTheDocument();
    expect(clearPendingBundle).not.toHaveBeenCalled();
    expect(newRecordBtn()).toHaveFocus();
  });

  it('Escape de vazgeçmektir', async () => {
    const clearPendingBundle = vi.fn(async () => undefined);
    render(<AppShell bridge={makeBridge({ clearPendingBundle })} initialBundle={createSampleEvidenceBundle()} />);
    await userEvent.click(newRecordBtn());
    await userEvent.keyboard('{Escape}');

    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(nav()).toBeInTheDocument();
    expect(clearPendingBundle).not.toHaveBeenCalled();
  });

  it('Tab odağı onay penceresinde tutar (arkadaki sayfaya kaçmaz)', async () => {
    render(<AppShell bridge={makeBridge()} initialBundle={createSampleEvidenceBundle()} />);
    await userEvent.click(newRecordBtn());
    const dialog = confirmDialog();
    const buttons = within(dialog).getAllByRole('button');
    for (let i = 0; i < buttons.length + 2; i++) {
      await userEvent.tab();
      expect(dialog).toContainElement(document.activeElement as HTMLElement);
    }
    await userEvent.tab({ shift: true });
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
  });

  it('onaylayınca paket ve saklanan bulgu silinir, karşılama ekranı gelir', async () => {
    const clearPendingBundle = vi.fn(async () => undefined);
    render(<AppShell bridge={makeBridge({ clearPendingBundle })} initialBundle={createSampleEvidenceBundle()} />);
    await userEvent.click(newRecordBtn());
    await userEvent.click(within(confirmDialog()).getByRole('button', { name: /Sil ve yeni kayıt/ }));

    expect(clearPendingBundle).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.queryByRole('navigation', { name: 'Bulgu kaydı adımları' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Örnek vakayla dene' })).toBeInTheDocument();
  });
});

describe('Adım değişiminde odak yeni adımın başlığına taşınır (T2)', () => {
  it('stepper ve alt çubuk düğmeleri odağı yeni adımın başlığına verir', async () => {
    render(<AppShell bridge={makeBridge()} initialBundle={createSampleEvidenceBundle()} />);
    await userEvent.click(stepBtn(/Kontrol Et/));
    expect(screen.getByRole('heading', { level: 1, name: /Temizlenen hassas verileri kontrol et/ })).toHaveFocus();

    await userEvent.click(screen.getByRole('button', { name: /Bulgu Kaydını Hazırla/ }));
    expect(screen.getByRole('heading', { level: 1, name: 'Bulgu kaydı' })).toHaveFocus();

    await userEvent.click(stepBtn(/Yakala/));
    expect(screen.getByRole('heading', { level: 1, name: /Pakete dahil edilecek kanıtları seç/ })).toHaveFocus();
  });

  it('ilk yüklemede ve kayıtlı bulgu geri yüklenirken odak çalınmaz', async () => {
    const bundle = createSampleEvidenceBundle();
    render(
      <AppShell
        bridge={makeBridge({
          loadPendingBundle: async () => ({
            bundle,
            review: {
              bundleId: bundle.id,
              step: 3,
              selected: { screenshot: true, errors: true, steps: true, files: true },
              title: null,
              category: null,
              expected: null,
              actual: null,
            },
          }),
        })}
      />,
    );
    await screen.findByText('Son yakalanan bulgu geri yüklendi');
    expect(screen.getByRole('heading', { level: 1, name: 'Bulgu kaydı' })).not.toHaveFocus();
    expect(document.body).toHaveFocus();
  });
});
