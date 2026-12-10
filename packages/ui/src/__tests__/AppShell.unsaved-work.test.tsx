// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppShell } from '../AppShell.js';
import { DEFAULT_UI_PREFERENCES, type HostBridge } from '../host-bridge.js';
import { createSampleEvidenceBundle } from '../sample-data.js';

afterEach(cleanup);

function makeBridge(extra: Partial<HostBridge> = {}): HostBridge & { setUnsavedWork: ReturnType<typeof vi.fn> } {
  return {
    mode: 'web',
    copyText: vi.fn().mockResolvedValue(true),
    downloadBinary: vi.fn(),
    loadPreferences: () => DEFAULT_UI_PREFERENCES,
    savePreferences: vi.fn(),
    setUnsavedWork: vi.fn(),
    ...extra,
  } as HostBridge & { setUnsavedWork: ReturnType<typeof vi.fn> };
}

const lastUnsaved = (bridge: { setUnsavedWork: ReturnType<typeof vi.fn> }) =>
  bridge.setUnsavedWork.mock.calls.at(-1)?.[0] as boolean | undefined;

describe('Kaydedilemeyen bulgu: sayfa kapatma uyarısı (W5)', () => {
  it('bulgu kaydedilebiliyorsa uyarı istenmez', async () => {
    const bridge = makeBridge({
      savePendingBundle: vi.fn().mockResolvedValue(undefined),
      saveFindingReview: vi.fn().mockResolvedValue(undefined),
    });
    render(<AppShell bridge={bridge} />);
    await userEvent.click(screen.getByRole('button', { name: 'Örnek vakayla dene' }));
    await waitFor(() => expect(bridge.savePendingBundle).toHaveBeenCalled());
    expect(bridge.setUnsavedWork).not.toHaveBeenCalledWith(true);
  });

  it('paket yazılamazsa uyarı açılır; Yeni kayıt sonrası kapanır', async () => {
    const bridge = makeBridge({
      savePendingBundle: vi.fn().mockRejectedValue(new Error('kota')),
      saveFindingReview: vi.fn().mockResolvedValue(undefined),
      clearPendingBundle: vi.fn().mockResolvedValue(undefined),
    });
    const user = userEvent.setup();
    render(<AppShell bridge={bridge} />);
    await user.click(screen.getByRole('button', { name: 'Örnek vakayla dene' }));
    await waitFor(() => expect(lastUnsaved(bridge)).toBe(true));

    await user.click(screen.getByRole('button', { name: 'Yeni kayıt' }));
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Sil ve yeni kayıt' }));
    await waitFor(() => expect(lastUnsaved(bridge)).toBe(false));
  });

  it('düzenleme yazılamazsa da uyarı açılır', async () => {
    const bridge = makeBridge({
      savePendingBundle: vi.fn().mockResolvedValue(undefined),
      saveFindingReview: vi.fn().mockRejectedValue(new Error('yazılamadı')),
    });
    render(<AppShell bridge={bridge} />);
    await userEvent.click(screen.getByRole('button', { name: 'Örnek vakayla dene' }));
    await waitFor(() => expect(lastUnsaved(bridge)).toBe(true));
  });

  it('kalıcı kayıt hiç yoksa açık bulgu kaydedilmemiş sayılır', async () => {
    const bridge = makeBridge();
    render(<AppShell bridge={bridge} initialBundle={createSampleEvidenceBundle()} />);
    await waitFor(() => expect(lastUnsaved(bridge)).toBe(true));
  });

  it('negatif: bulgu yokken uyarı istenmez', () => {
    const bridge = makeBridge();
    render(<AppShell bridge={bridge} />);
    expect(bridge.setUnsavedWork).not.toHaveBeenCalledWith(true);
  });
});
