// @vitest-environment happy-dom
import { act, renderHook } from '@testing-library/react';
import type { EvidenceBundle } from '@qa-copilot/core';
import type { BugDraft } from '@qa-copilot/jira-kit';
import { describe, expect, it, vi } from 'vitest';
import { useByoChat, type UseByoChatArgs } from '../hooks/useByoChat.js';
import { DEFAULT_UI_PREFERENCES, type HostBridge } from '../host-bridge.js';
import { createSampleEvidenceBundle } from '../sample-data.js';

/** Kopyalama kaydı yalnızca kopyalanan pakete ve hâlâ pakette duran kayıtlara referans izni verir. */
const RESPONSE = JSON.stringify({
  title: '[WEB] BYO başlık',
  findingCategory: 'functional',
  severity: 'high',
  suspectedLayer: 'backend',
  triageReasoning: 'Sunucu hata döndü.',
  environmentSummary: 'Chrome 131',
  preconditions: [],
  stepsToReproduce: ['Kuponu uygula'],
  expectedResult: 'İndirim uygulanmalı',
  actualResult: '500 döndü',
  missingInformation: [],
  evidenceRefs: ['n1', 'c1'],
  redactionsApplied: 0,
});

function setup(initial: EvidenceBundle) {
  let applied: BugDraft | null = null;
  const bridge: HostBridge = {
    mode: 'web',
    copyText: vi.fn().mockResolvedValue(true),
    downloadBinary: vi.fn(),
    loadPreferences: () => DEFAULT_UI_PREFERENCES,
    savePreferences: vi.fn(),
  };
  const base: Omit<UseByoChatArgs, 'filteredBundle'> = {
    bridge,
    tone: 'standard',
    redactionOptions: {},
    setInlineAlert: vi.fn(),
    setExternalDraft: ((v: BugDraft | null) => {
      applied = v;
    }) as UseByoChatArgs['setExternalDraft'],
    setCustomTitle: vi.fn(),
    notify: vi.fn(),
  };
  const hook = renderHook((props: { filteredBundle: EvidenceBundle }) => useByoChat({ ...base, ...props }), {
    initialProps: { filteredBundle: initial },
  });
  async function copy() {
    await act(() => hook.result.current.handleCopyByoPrompt());
  }
  function apply(): BugDraft {
    act(() => hook.result.current.setByoJsonInput(RESPONSE));
    act(() => hook.result.current.handleApplyByoResponse());
    return applied!;
  }
  return { hook, copy, apply };
}

describe('useByoChat — kopyalama kaydı pakete bağlıdır', () => {
  it('aynı pakette kopyalanan kimlikler kabul edilir', async () => {
    const { copy, apply } = setup(createSampleEvidenceBundle());
    await copy();
    expect(apply().evidenceRefs).toEqual(['n1', 'c1']);
  });

  it('kopyalamadan sonra başka paket yüklenince eski kimlikler aynı adla dursa bile kabul edilmez', async () => {
    const { hook, copy, apply } = setup(createSampleEvidenceBundle());
    await copy();
    hook.rerender({ filteredBundle: { ...createSampleEvidenceBundle(), id: 'bundle-baska' } });
    expect(apply().evidenceRefs).toEqual([]);
  });

  it('kopyalamadan sonra pakette çıkarılan kayıt referans olarak düşer', async () => {
    const bundle = createSampleEvidenceBundle();
    const { hook, copy, apply } = setup(bundle);
    await copy();
    hook.rerender({ filteredBundle: { ...bundle, consoleErrors: [] } });
    expect(apply().evidenceRefs).toEqual(['n1']);
  });
});
