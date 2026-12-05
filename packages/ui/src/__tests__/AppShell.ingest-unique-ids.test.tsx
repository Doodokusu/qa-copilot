// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest';
import { buildCopyableByoChatPrompt } from '@qa-copilot/llm-adapters';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppShell } from '../AppShell.js';
import {
  DEFAULT_UI_PREFERENCES,
  type HostBridge,
  type LlmGenerateDraftRequest,
  type LlmGenerateDraftResponse,
} from '../host-bridge.js';

afterEach(cleanup);

/**
 * İki HAR dosyası art arda eklenince ikisi de `har-1` üretiyordu. Belirsiz kimlik istemde yok sayıldığından
 * testçinin ikinci dosyadan seçtiği ana hata AI'a sessizce ulaşmıyordu.
 */
const harWith = (method: string, url: string, status: number) =>
  JSON.stringify({
    log: {
      entries: [
        {
          startedDateTime: '2026-12-05T10:00:00.000Z',
          time: 5,
          request: { method, url },
          response: { status, content: { text: '{}' } },
        },
      ],
    },
  });

function pasteText(text: string) {
  const ev = new Event('paste', { bubbles: true });
  Object.defineProperty(ev, 'clipboardData', { value: { files: [], getData: () => text } });
  window.dispatchEvent(ev);
}

function setup() {
  const generateDraft = vi.fn<(req: LlmGenerateDraftRequest) => Promise<LlmGenerateDraftResponse>>(async () => {
    throw new Error('test: yanıt gerekmiyor');
  });
  const bridge: HostBridge = {
    mode: 'web',
    copyText: vi.fn().mockResolvedValue(true),
    downloadBinary: vi.fn(),
    loadPreferences: () => ({ ...DEFAULT_UI_PREFERENCES, llmProvider: 'ollama' }),
    savePreferences: vi.fn(),
    llm: {
      hasSessionApiKey: vi.fn(async () => false),
      setSessionApiKey: vi.fn(),
      clearSessionApiKey: vi.fn(),
      generateDraft,
      summarizeSession: vi.fn(),
      testConnection: vi.fn(),
    },
  };
  return { bridge, generateDraft };
}

describe('İki HAR eklenince ikinci dosyadan seçilen ana hata AI istemine ulaşır', () => {
  it('seçilen kayıt pakette tek kimlikle durur ve istemde odak yönergesini alır', async () => {
    const { bridge, generateDraft } = setup();
    const user = userEvent.setup();
    render(<AppShell bridge={bridge} />);

    pasteText(harWith('GET', 'https://shop.example.test/api/catalog', 404));
    await screen.findByRole('navigation', { name: 'Bulgu kaydı adımları' });
    pasteText(harWith('POST', 'https://shop.example.test/api/payment', 503));

    await user.click(await screen.findByRole('button', { name: 'Ağ ve konsol hatalarını incele' }));
    await user.click(await screen.findByRole('button', { name: /503\s+POST \/api\/payment/ }));
    await user.click(screen.getByRole('button', { name: 'Yerel taslakta ana hata' }));
    await user.click(screen.getAllByRole('button', { name: /Bulgu Kaydı/ })[0]!);
    await user.click(screen.getByRole('button', { name: 'AI ile Geliştir' }));

    await waitFor(() => expect(generateDraft).toHaveBeenCalledTimes(1));
    const req = generateDraft.mock.calls[0]![0];
    const ids = req.bundle.networkErrors.map((n) => n.id);
    expect(new Set(ids).size).toBe(ids.length);

    const pickedId = req.primaryNetworkErrorId!;
    expect(req.bundle.networkErrors.find((n) => n.id === pickedId)?.url).toContain('/api/payment');
    // Aynı istem oluşturucu ve sabitleme: belirsiz kimlik olsaydı odak yönergesi yazılmazdı
    const prompt = buildCopyableByoChatPrompt(req.bundle, { primaryNetworkErrorId: pickedId });
    expect(prompt.fullPrompt).toContain(`ana hata olarak seçtiği ağ kaydı: "${pickedId}"`);
  });
});
