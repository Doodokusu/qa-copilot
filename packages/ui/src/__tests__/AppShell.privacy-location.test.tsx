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

describe('Adım 2: maskelenen verinin yeri testçi dilinde', () => {
  it('liste iç yol (networkErrors[0]…) göstermez; hangi istek ve hangi bölüm olduğunu söyler', async () => {
    const user = userEvent.setup();
    render(<AppShell bridge={makeBridge()} initialBundle={createSampleEvidenceBundle()} />);
    const nav = screen.getByRole('navigation', { name: 'Bulgu kaydı adımları' });
    await user.click(within(nav).getByRole('button', { name: /Kontrol Et/ }));

    const main = screen.getByRole('main');
    expect(main.textContent).not.toMatch(/networkErrors|consoleErrors|requestHeaders|environment\.|steps\[|files\[|\[\d+\]/);
    // Örnek vakadaki ağ hatası yöntemi ve yoluyla anılır
    expect(within(main).getAllByText(/^Ağ hatası (GET|POST|PUT|PATCH|DELETE) \//).length).toBeGreaterThan(0);
  });
});
