// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppShell } from '../AppShell.js';
import { DEFAULT_UI_PREFERENCES, type HostBridge, type LlmGenerateDraftResponse } from '../host-bridge.js';
import { createSampleEvidenceBundle } from '../sample-data.js';

afterEach(cleanup);

const AI_TITLE = '[WEB] AI: Kupon uygulanınca toplam güncellenmiyor';
const DRAFT: LlmGenerateDraftResponse['draft'] = {
  title: AI_TITLE,
  findingCategory: 'functional',
  severity: 'high',
  suspectedLayer: 'backend',
  triageReasoning: 'Kupon isteği 500 döndü.',
  environmentSummary: 'Chrome 131',
  preconditions: [],
  stepsToReproduce: ['Kuponu uygula.'],
  expectedResult: '200 OK',
  actualResult: '500',
  missingInformation: [],
  evidenceRefs: [],
  redactionsApplied: 0,
};

function bridge(): HostBridge {
  return {
    mode: 'web',
    copyText: vi.fn().mockResolvedValue(true),
    downloadBinary: vi.fn(),
    loadPreferences: () => ({ ...DEFAULT_UI_PREFERENCES, llmProvider: 'ollama' }),
    savePreferences: vi.fn(),
    llm: {
      hasSessionApiKey: vi.fn(async () => false),
      clearSessionApiKey: vi.fn(),
      generateDraft: vi.fn(async () => ({ draft: DRAFT, providerId: 'ollama' as const, usedFallback: false, latencyMs: 40 })),
      summarizeSession: vi.fn(),
      testConnection: vi.fn(),
    },
  };
}

const stepper = () => within(screen.getByRole('navigation', { name: 'Bulgu kaydı adımları' }));
const title = () => screen.getByLabelText('Bulgu başlığı', { exact: true });

async function aiDraftOnStep3(b: HostBridge) {
  render(<AppShell bridge={b} initialBundle={createSampleEvidenceBundle()} />);
  await userEvent.click(stepper().getByRole('button', { name: /Bulgu Kaydı/ }));
  await userEvent.click(await screen.findByRole('button', { name: 'AI ile geliştir' }));
  expect(await screen.findByDisplayValue(AI_TITLE)).toBeInTheDocument();
}

describe('AI taslağı kanıt kapsamına bağlıdır, nesne kimliğine değil', () => {
  it('Yakala adımına dönüp gelince taslak yerinde; kanıt çıkarılınca gizlenir, geri konunca istek olmadan döner', async () => {
    const b = bridge();
    await aiDraftOnStep3(b);

    await userEvent.click(stepper().getByRole('button', { name: /Yakala/ }));
    await userEvent.click(stepper().getByRole('button', { name: /Bulgu Kaydı/ }));
    expect(title()).toHaveValue(AI_TITLE);

    await userEvent.click(stepper().getByRole('button', { name: /Yakala/ }));
    const steps = screen.getByRole('checkbox', { name: 'Kullanıcı adımları' });
    await userEvent.click(steps);
    await userEvent.click(stepper().getByRole('button', { name: /Bulgu Kaydı/ }));
    expect(title()).not.toHaveValue(AI_TITLE);
    expect(screen.queryByRole('button', { name: 'Yerel taslağa dön' })).toBeNull();

    await userEvent.click(stepper().getByRole('button', { name: /Yakala/ }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Kullanıcı adımları' }));
    await userEvent.click(stepper().getByRole('button', { name: /Bulgu Kaydı/ }));
    expect(title()).toHaveValue(AI_TITLE);
    expect(b.llm!.generateDraft).toHaveBeenCalledTimes(1);
  });

  it('"Yerel taslağa dön" taslağı kalıcı olarak bırakır; kapsam gidip gelince geri gelmez', async () => {
    await aiDraftOnStep3(bridge());
    await userEvent.click(screen.getByRole('button', { name: 'Yerel taslağa dön' }));
    expect(title()).not.toHaveValue(AI_TITLE);
    await userEvent.click(stepper().getByRole('button', { name: /Yakala/ }));
    await userEvent.click(stepper().getByRole('button', { name: /Bulgu Kaydı/ }));
    expect(title()).not.toHaveValue(AI_TITLE);
  });
});
