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
    expect(screen.getByRole('region', { name: 'Paylaşılacaklar' })).toHaveTextContent(/Gizlilik kontrolü\s*Yapılmadı/);
  });
});
