import { describe, expect, it } from 'vitest';
import type { EvidenceBundle } from '@qa-copilot/core';
import { redactEvidenceBundle } from '@qa-copilot/redaction';
import { parseJsonBugDraft, sanitizeBugDraftOutput } from '../json-guard.js';

const T = '2026-12-10T10:00:00.000Z';
const bundle: EvidenceBundle = {
  id: 'b-perf', createdAt: T, channel: 'web', environment: { platform: 'web' },
  steps: [{ id: 's1', timestamp: T, action: 'click', label: 'Öde' }],
  networkErrors: [], consoleErrors: [], files: [], noiseFilteredCount: 0,
  performance: {
    pages: [],
    slowRequests: [{ id: 'r1', method: 'POST', url: 'https://shop.test/api/odeme', durationMs: 6100, timestamp: T }],
    stepWaits: [],
  },
};

const MODEL = {
  title: 'Ödeme yavaş', findingCategory: 'performance', severity: 'medium', suspectedLayer: 'backend',
  triageReasoning: 'POST /api/odeme 6,1 sn sürdü.', preconditions: [], stepsToReproduce: ['Öde'],
  expectedResult: 'Hızlı', actualResult: 'Yavaş', missingInformation: [],
  evidenceRefs: ['perf-1', 'perf-9', 's1'], redactionsApplied: 0,
  performanceLines: ['kötü: uydurma satır'],
};

describe('AI taslağı: performans satırları paketten gelir', () => {
  it('modelin yazdığı satır atılır, paketteki satır yazılır; yalnızca var olan perf-N kaynak kalır', () => {
    const { sanitized, report } = redactEvidenceBundle(bundle);
    const draft = sanitizeBugDraftOutput(parseJsonBugDraft(JSON.stringify(MODEL)), sanitized, report);
    expect(draft.performanceLines).toEqual(['kötü: En yavaş istek: POST https://shop.test/api/odeme 6,1 sn']);
    expect(draft.evidenceRefs).toEqual(['perf-1', 's1']);
  });

  it('modele gönderilmeyen performans kaynağı (allowedIds dışında) kabul edilmez', () => {
    const { sanitized, report } = redactEvidenceBundle(bundle);
    const draft = sanitizeBugDraftOutput(parseJsonBugDraft(JSON.stringify(MODEL)), sanitized, report, undefined, new Set(['s1']));
    expect(draft.evidenceRefs).toEqual(['s1']);
  });

  it('pakette performans yoksa alan hiç yazılmaz', () => {
    const { performance: _p, ...plain } = bundle;
    const { sanitized, report } = redactEvidenceBundle(plain);
    expect(sanitizeBugDraftOutput(parseJsonBugDraft(JSON.stringify(MODEL)), sanitized, report)).not.toHaveProperty('performanceLines');
  });
});
