import { describe, expect, it } from 'vitest';
import type { EvidenceBundle } from '@qa-copilot/core';
import { FindingCategorySchema } from '@qa-copilot/core';
import { BugSeveritySchema, ModelBugDraftSchema, SuspectedLayerSchema } from '@qa-copilot/jira-kit';
import { redactEvidenceBundle } from '@qa-copilot/redaction';
import { SessionReportSchema, buildBugDraftPrompt, buildSessionSummaryPrompt } from '../index.js';

const MARKER = 'YANIT BİÇİMİ (BAĞLAYICI)';

function bundle(): EvidenceBundle {
  return {
    id: 'b-1',
    createdAt: '2026-12-03T19:00:00Z',
    channel: 'web',
    environment: { platform: 'web', browser: 'Chrome 131', os: 'macOS 15' },
    userNote: 'not',
    steps: [{ id: 's1', timestamp: '10:00:00', action: 'click', label: 'Öde' }],
    networkErrors: [],
    consoleErrors: [],
    files: [],
    noiseFilteredCount: 0,
  };
}

describe('Prompt ↔ şema sözleşmesi: modele alan adları ve değerler verilir (drift bekçisi)', () => {
  const { sanitized, report } = redactEvidenceBundle(bundle());

  it('pozitif: bug taslağı sistem isteminde şemanın TÜM alanları geçer', () => {
    const { systemPrompt } = buildBugDraftPrompt(sanitized, report);
    for (const key of Object.keys(ModelBugDraftSchema.shape)) {
      expect(systemPrompt, `alan "${key}" sözleşmede yok`).toContain(key);
    }
    expect(systemPrompt).not.toContain('networkRequests');
  });

  it('pozitif: bug taslağı isteminde enum değerleri şemadan türetilmiş olarak geçer', () => {
    const { systemPrompt } = buildBugDraftPrompt(sanitized, report);
    for (const v of [...BugSeveritySchema.options, ...SuspectedLayerSchema.options, ...FindingCategorySchema.options]) {
      expect(systemPrompt, `enum değeri "${v}" sözleşmede yok`).toContain(v);
    }
  });

  it('pozitif: oturum özeti sistem isteminde SessionReport şemasının TÜM alanları geçer', () => {
    const { systemPrompt } = buildSessionSummaryPrompt('Sepet', [sanitized], []);
    for (const key of Object.keys(SessionReportSchema.shape)) {
      expect(systemPrompt, `alan "${key}" sözleşmede yok`).toContain(key);
    }
  });

  it('sözleşme sistem isteminde tam bir kez bulunur; güvenilmez kanıt bloğuna ve kullanıcı istemine girmez', () => {
    const bug = buildBugDraftPrompt(sanitized, report);
    expect(bug.systemPrompt.split(MARKER)).toHaveLength(2);
    expect(bug.userPrompt).not.toContain(MARKER);
    const session = buildSessionSummaryPrompt('Sepet', [sanitized], []);
    expect(session.systemPrompt.split(MARKER)).toHaveLength(2);
    expect(session.userPrompt).not.toContain(MARKER);
  });

  it('modelin bilemeyeceği ya da yerelde ezilen alanlar için açık yönerge vardır', () => {
    const { systemPrompt } = buildBugDraftPrompt(sanitized, report);
    expect(systemPrompt).toMatch(/redactionsApplied[^\n]*(aynen|yazma|sistem)/i);
    expect(systemPrompt).toMatch(/technicalEvidenceJson[^\n]*(yazma|üretme)/i);
    const session = buildSessionSummaryPrompt('Sepet', [sanitized], []).systemPrompt;
    expect(session).toMatch(/bugsCapturedCount/);
  });

  it('negatif: sözleşme bölümü kanıt/kullanıcı verisinden etkilenmez (aynı metin, farklı paket)', () => {
    const other = redactEvidenceBundle({ ...bundle(), userNote: 'tamamen başka bir not' });
    const a = buildBugDraftPrompt(sanitized, report).systemPrompt;
    const b = buildBugDraftPrompt(other.sanitized, other.report).systemPrompt;
    expect(a).toBe(b);
  });
});
