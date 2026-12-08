// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BugDraft } from '@qa-copilot/jira-kit';
import { AppShell } from '../AppShell.js';
import { DEFAULT_UI_PREFERENCES, type HostBridge, type LlmGenerateDraftResponse } from '../host-bridge.js';
import { createSampleEvidenceBundle } from '../sample-data.js';

afterEach(cleanup);

/** Yanıtı testin elle bitirdiği AI köprüsü (ilk anda ekrandaki taslağı okuyup ondan yanıt kurabilmek için). */
function setup() {
  const pending: Array<(v: LlmGenerateDraftResponse) => void> = [];
  const generateDraft = vi.fn(() => new Promise<LlmGenerateDraftResponse>((r) => pending.push(r)));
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
  const finish = (draft: BugDraft, usedFallback = false) =>
    act(async () => pending.shift()!({ draft, providerId: 'ollama', usedFallback, latencyMs: 5 }));
  return { bridge, finish };
}

async function openStep3(bridge: HostBridge) {
  const user = userEvent.setup();
  render(<AppShell bridge={bridge} initialBundle={createSampleEvidenceBundle()} />);
  const nav = screen.getByRole('navigation', { name: 'Bulgu kaydı adımları' });
  await user.click(within(nav).getByRole('button', { name: /Bulgu Kaydı/ }));
  return user;
}

const value = (id: string) => (document.getElementById(id) as HTMLInputElement).value;

/** Ekranda görünen taslak: AI yanıtı bundan türetilir, böylece yalnızca testin değiştirdiği alanlar farklıdır. */
function visibleDraft(): BugDraft {
  const steps = document.querySelectorAll('ol[aria-labelledby="draft-steps-heading"] li');
  return {
    title: value('draft-title'),
    findingCategory: value('draft-category') as BugDraft['findingCategory'],
    severity: value('draft-severity') as BugDraft['severity'],
    suspectedLayer: value('draft-layer') as BugDraft['suspectedLayer'],
    triageReasoning: value('draft-triage'),
    environmentSummary: 'Chrome 131',
    preconditions: [],
    stepsToReproduce: [...steps].map((li) => li.textContent ?? ''),
    expectedResult: value('draft-expected'),
    actualResult: value('draft-actual'),
    missingInformation: value('draft-checks').split('\n').filter(Boolean),
    evidenceRefs: [],
    redactionsApplied: 0,
  };
}

const marked = () => [...document.querySelectorAll('.is-ai-changed')];
const metaPill = (id: string) => document.getElementById(id)!.querySelector('.qc-pill')!.textContent;

describe('AI yanıtı: neyin değiştiği hem metinle hem alanın kendisinde görünür', () => {
  it('değişen alanları sayar ve adlandırır; yalnız onlar işaretlenir', async () => {
    const { bridge, finish } = setup();
    const user = await openStep3(bridge);
    const ai = { ...visibleDraft(), title: 'AI başlığı', actualResult: 'Kupon uygulanmıyor, sepet tutarı aynı kalıyor' };
    await user.click(screen.getByRole('button', { name: 'AI ile geliştir' }));
    await finish(ai);

    expect(await screen.findByText('AI 2 alanı güncelledi: başlık, gerçekleşen.')).toBeInTheDocument();
    expect(metaPill('draft-title-meta')).toBe('AI güncelledi');
    expect(metaPill('draft-actual-meta')).toBe('AI güncelledi');
    expect(metaPill('draft-expected-meta')).toBe('AI önerisi');
    // Kısa vurgu yalnızca değişen alanların kutusunda
    expect(marked()).toHaveLength(2);
    expect(marked()[0]).toContainElement(document.getElementById('draft-title'));
    expect(marked()[1]).toContainElement(document.getElementById('draft-actual'));
  });

  it('testçinin düzenlediği alan sayılmaz ve işaretlenmez: değeri korunur', async () => {
    const { bridge, finish } = setup();
    const user = await openStep3(bridge);
    const title = screen.getByLabelText('Bulgu başlığı');
    await user.clear(title);
    await user.type(title, 'Benim başlığım');
    const ai = { ...visibleDraft(), title: 'AI başlığı', expectedResult: 'Kupon indirimi sepete yansır' };
    await user.click(screen.getByRole('button', { name: 'AI ile geliştir' }));
    await finish(ai);

    expect(await screen.findByText('AI 1 alanı güncelledi: beklenen.')).toBeInTheDocument();
    expect(title).toHaveValue('Benim başlığım');
    expect(metaPill('draft-title-meta')).toBe('düzenlendi');
    expect(marked()).toHaveLength(1);
    expect(marked()[0]).toContainElement(document.getElementById('draft-expected'));
  });

  it('seçim ve liste alanları da işaretlenir (önem, adımlar)', async () => {
    const { bridge, finish } = setup();
    const user = await openStep3(bridge);
    const base = visibleDraft();
    const ai = {
      ...base,
      severity: base.severity === 'critical' ? ('low' as const) : ('critical' as const),
      stepsToReproduce: [...base.stepsToReproduce, 'Sepet tutarını kontrol et'],
    };
    await user.click(screen.getByRole('button', { name: 'AI ile geliştir' }));
    await finish(ai);

    expect(await screen.findByText('AI 2 alanı güncelledi: önem, adımlar.')).toBeInTheDocument();
    expect(marked()).toHaveLength(2);
    expect(marked()[0]).toContainElement(document.getElementById('draft-severity'));
    expect(marked()[1]).toContainElement(screen.getByRole('list', { name: 'Yeniden üretme adımları' }));
  });

  it('AI hiçbir şeyi değiştirmediyse bunu söyler ve hiçbir alanı işaretlemez', async () => {
    const { bridge, finish } = setup();
    const user = await openStep3(bridge);
    const ai = visibleDraft();
    await user.click(screen.getByRole('button', { name: 'AI ile geliştir' }));
    await finish(ai);

    expect(await screen.findByText('AI taslakta değişiklik önermedi.')).toBeInTheDocument();
    expect(marked()).toHaveLength(0);
  });

  it('yeni istek ve "Yerel taslağa dön" önceki işaretleri kaldırır', async () => {
    const { bridge, finish } = setup();
    const user = await openStep3(bridge);
    const ai = { ...visibleDraft(), title: 'AI başlığı' };
    await user.click(screen.getByRole('button', { name: 'AI ile geliştir' }));
    await finish(ai);
    expect(marked()).toHaveLength(1);

    // İkinci istek sürerken eski vurgu kalmaz (yanıt gelince yeniden oynayabilsin)
    await user.click(screen.getByRole('button', { name: 'AI ile geliştir' }));
    expect(marked()).toHaveLength(0);
    await finish({ ...ai, actualResult: 'Yeni gerçekleşen' });
    expect(marked()).toHaveLength(1);

    await user.click(screen.getByRole('button', { name: 'Yerel taslağa dön' }));
    expect(marked()).toHaveLength(0);
    expect(metaPill('draft-title-meta')).toBe('otomatik');
  });

  it('AI yanıt vermeyip yerel taslağa düşüldüyse alan işaretlenmez', async () => {
    const { bridge, finish } = setup();
    const user = await openStep3(bridge);
    const ai = { ...visibleDraft(), title: 'Yerel yedek başlık' };
    await user.click(screen.getByRole('button', { name: 'AI ile geliştir' }));
    await finish(ai, true);

    expect(await screen.findByText('AI yanıt vermedi; yerel taslak kullanıldı.')).toBeInTheDocument();
    expect(marked()).toHaveLength(0);
  });
});
