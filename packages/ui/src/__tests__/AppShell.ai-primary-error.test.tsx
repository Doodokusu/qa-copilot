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

/**
 * Testçinin Adım 1'de seçtiği ana ağ hatası "AI ile Geliştir" isteğine de gider.
 * Dizin değil kimlik taşınır: dizin, kanıt filtreleme ve bütçe kırpmasıyla kayar.
 */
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
      setSessionApiKey: vi.fn(),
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

describe('AI taslağı testçinin seçtiği ana ağ hatasını alır', () => {
  it('seçilen hatanın kimliği generateDraft isteğine eklenir', async () => {
    const { bridge, bundle, generateDraft } = setup();
    const user = userEvent.setup();
    render(<AppShell bridge={bridge} initialBundle={bundle} />);

    await user.click(screen.getByRole('button', { name: 'Ağ ve konsol hatalarını incele' }));
    await user.click(screen.getByRole('button', { name: /404\s+GET \/api\/catalog/ }));
    await user.click(screen.getByRole('button', { name: 'Yerel taslakta ana hata' }));
    await user.click(stepBtn(/Bulgu Kaydı/));
    await user.click(screen.getByRole('button', { name: 'AI ile Geliştir' }));

    await waitFor(() => expect(generateDraft).toHaveBeenCalledTimes(1));
    expect(generateDraft.mock.calls[0]![0].primaryNetworkErrorId).toBe('catalog-error');
  });

  it('seçim yoksa istek alanı taşımaz (otomatik seçim istem tarafında kalır)', async () => {
    const { bridge, bundle, generateDraft } = setup();
    const user = userEvent.setup();
    render(<AppShell bridge={bridge} initialBundle={bundle} />);

    await user.click(stepBtn(/Bulgu Kaydı/));
    await user.click(screen.getByRole('button', { name: 'AI ile Geliştir' }));

    await waitFor(() => expect(generateDraft).toHaveBeenCalledTimes(1));
    expect(generateDraft.mock.calls[0]![0]).not.toHaveProperty('primaryNetworkErrorId');
  });
});
