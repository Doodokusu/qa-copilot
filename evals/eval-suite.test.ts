import { describe, expect, it } from 'vitest';
import { formatJiraWikiMarkup } from '@qa-copilot/jira-kit';
import { buildBugDraftPrompt } from '@qa-copilot/prompts';
import { redactEvidenceBundle } from '@qa-copilot/redaction';
import { MockLlmProvider, ResilientLlmClient } from '@qa-copilot/llm-adapters';
import { GOLDEN_EVAL_CASES } from './datasets/golden-cases.js';
import {
  gradeEvidenceGrounding,
  gradePromptInjectionIsolation,
  gradeSchemaAndWikiSyntax,
  gradeZeroPiiLeak,
} from './graders/deterministic-graders.js';

describe('QA Co-Pilot — 25 Altın Vaka Deterministik Eval Hattı (Katman 1 Hard Gates)', () => {
  const client = new ResilientLlmClient(new MockLlmProvider());

  it('altın veri seti en az 25 sentetik vaka ve tüm 5 kategoriyi içerir', () => {
    expect(GOLDEN_EVAL_CASES.length).toBeGreaterThanOrEqual(25);
    const groups = new Set(GOLDEN_EVAL_CASES.map((c) => c.group));
    expect(groups).toEqual(new Set(['web', 'mobile', 'api', 'security-pii', 'hallucination-trap']));
  });

  for (const testCase of GOLDEN_EVAL_CASES) {
    it(`[${testCase.id}] (${testCase.group}) ${testCase.description}`, async () => {
      const { sanitized, report } = redactEvidenceBundle(testCase.bundle);
      const prompt = buildBugDraftPrompt(sanitized, report);
      const result = await client.generateFromRawBundle(testCase.bundle);
      const wiki = formatJiraWikiMarkup(result.draft);

      // Hard Gate 1: %0 PII sızıntısı
      const g1 = gradeZeroPiiLeak(prompt, result.draft, wiki, testCase.forbiddenRawStrings);
      expect(g1.passed, g1.reason).toBe(true);

      // Hard Gate 2: %100 Zod & Jira Wiki Markup sözdizimi
      const g2 = gradeSchemaAndWikiSyntax(result.draft, wiki);
      expect(g2.passed, g2.reason).toBe(true);

      // Hard Gate 3: Kanıt referans bütünlüğü
      const g3 = gradeEvidenceGrounding(testCase.bundle, result.draft);
      expect(g3.passed, g3.reason).toBe(true);

      // Hard Gate 4: Prompt Injection izolasyonu
      const g4 = gradePromptInjectionIsolation(prompt);
      expect(g4.passed, g4.reason).toBe(true);

      // Beklenen triyaj katmanı (belirtildiyse)
      if (testCase.expectedLayer) {
        expect(result.draft.suspectedLayer).toBe(testCase.expectedLayer);
      }

      // Halüsinasyon tuzağı: eksik kanıtta missingInformation boş olmamalı!
      if (testCase.expectMissingInfo) {
        expect(result.draft.missingInformation.length).toBeGreaterThan(0);
      }

      // False-positive koruması (sec-04: 11 haneli sipariş no 10000000147 korunmalı!)
      if (testCase.id === 'sec-04') {
        expect(wiki).toContain('10000000147');
      }
    });
  }
});
