// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest';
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
import { createSampleEvidenceBundle } from '../sample-data.js';

afterEach(cleanup);

/** Performans kanıtı AI isteğine yalnızca Yakala adımında seçiliyse gider (docs/15); ekip eşiği de taşınır. */
function setup() {
  const generateDraft = vi.fn<(req: LlmGenerateDraftRequest) => Promise<LlmGenerateDraftResponse>>(async () => ({
    draft: {
      title: '[WEB] AI başlık',
      findingCategory: 'functional',
      severity: 'high',
      suspectedLayer: 'backend',
      triageReasoning: 'Sunucu hata döndü.',
      environmentSummary: 'Chrome 131 · macOS 15',
      preconditions: [],
      stepsToReproduce: ['Kataloğu aç'],
      expectedResult: 'Liste gelmeli',
      actualResult: '404 döndü',
      missingInformation: [],
      evidenceRefs: [],
      redactionsApplied: 0,
    },
    providerId: 'ollama',
    usedFallback: false,
    latencyMs: 5,
  }));
  const bridge: HostBridge = {
    mode: 'web',
    copyText: vi.fn().mockResolvedValue(true),
    downloadBinary: vi.fn(),
    loadPreferences: () => ({ ...DEFAULT_UI_PREFERENCES, llmProvider: 'ollama' }),
    savePreferences: vi.fn(),
    llm: {
      hasSessionApiKey: vi.fn(async () => false),
      clearSessionApiKey: vi.fn(),
      generateDraft,
      summarizeSession: vi.fn(),
      testConnection: vi.fn(),
    },
  };
  const bundle = createSampleEvidenceBundle();
  bundle.networkErrors.push({
    ...bundle.networkErrors[0]!,
    id: 'catalog-error',
    method: 'GET',
    url: 'https://shop.example.test/api/catalog',
    status: 404,
  });
  return { bridge, bundle, generateDraft };
}

const stepBtn = (name: RegExp) => screen.getAllByRole('button', { name })[0]!;
const T = '2026-12-10T10:00:00.000Z';
const slow = {
  pages: [{ id: 'page-1', url: 'https://shop.example.test/odeme', capturedAt: T, lcpMs: 4800 }],
  slowRequests: [{ id: 'r1', method: 'POST', url: 'https://shop.example.test/api/odeme', durationMs: 6100, timestamp: T }],
  stepWaits: [],
};

describe('AI isteği: performans kanıtı', () => {
  it('kötü kalem varsa kendiliğinden seçili gelir ve maskelenmiş paketle gider', async () => {
    const { bridge, bundle, generateDraft } = setup();
    const user = userEvent.setup();
    render(<AppShell bridge={bridge} initialBundle={{ ...bundle, performance: slow }} />);

    expect(screen.getByRole('checkbox', { name: /Performans/ })).toBeChecked();
    await user.click(stepBtn(/Bulgu Kaydı/));
    await user.click(screen.getByRole('button', { name: 'AI ile geliştir' }));

    await waitFor(() => expect(generateDraft).toHaveBeenCalledTimes(1));
    expect(generateDraft.mock.calls[0]![0].bundle.performance?.slowRequests[0]?.durationMs).toBe(6100);
  });

  it('testçi işareti kaldırırsa performans isteğe girmez', async () => {
    const { bridge, bundle, generateDraft } = setup();
    const user = userEvent.setup();
    render(<AppShell bridge={bridge} initialBundle={{ ...bundle, performance: slow }} />);

    await user.click(screen.getByRole('checkbox', { name: /Performans/ }));
    await user.click(stepBtn(/Bulgu Kaydı/));
    await user.click(screen.getByRole('button', { name: 'AI ile geliştir' }));

    await waitFor(() => expect(generateDraft).toHaveBeenCalledTimes(1));
    expect(generateDraft.mock.calls[0]![0].bundle).not.toHaveProperty('performance');
  });
});
