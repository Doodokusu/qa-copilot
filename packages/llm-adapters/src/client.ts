import type { EvidenceBundle } from '@qa-copilot/core';
import type { DraftTone } from '@qa-copilot/jira-kit';
import { buildBugDraftPrompt, type BuildBugPromptOptions } from '@qa-copilot/prompts';
import { redactEvidenceBundle, redactText, type RedactionOptions } from '@qa-copilot/redaction';
import { MockLlmProvider } from './providers/mock.js';
import type { BugDraftGenerationResult, LlmProvider } from './types.js';

export interface GenerateDraftPipelineOptions extends BuildBugPromptOptions {
  redactionOptions?: RedactionOptions;
  enableFallbackToMock?: boolean;
}

/**
 * ResilientLlmClient — Güvenli ve Kesintisiz Üretim Hattı
 *
 * Sırasıyla şunları garanti eder:
 * 1. Gönderimden önce her paketi @qa-copilot/redaction ile yerel maskeler.
 * 2. Prompt'u <UNTRUSTED_EVIDENCE> sınırlarıyla kurar ve son savunma PII taramasından geçirir.
 * 3. Seçili kurumsal LLM sağlayıcısını çağırıp Zod şemasıyla doğrular.
 * 4. Ağ hatası, zaman aşımı veya bozuk JSON olursa kullanıcıyı yarı yolda bırakmadan
 *    otomatik olarak MockLlmProvider yedeğine düşer (Graceful Degradation).
 */
export class ResilientLlmClient {
  private readonly fallback = new MockLlmProvider();

  constructor(private readonly provider: LlmProvider) {}

  async generateFromRawBundle(
    rawBundle: EvidenceBundle,
    options: GenerateDraftPipelineOptions = {},
  ): Promise<BugDraftGenerationResult> {
    const started = Date.now();
    const { sanitized, report } = redactEvidenceBundle(rawBundle, options.redactionOptions);
    const builtPrompt = buildBugDraftPrompt(sanitized, report, options);

    // Son savunma hattı: prompt içinden tek bir maskelenmemiş PII geçemediğini doğrula
    const finalPromptCheck = redactText(builtPrompt.userPrompt, options.redactionOptions);
    const safePrompt = {
      ...builtPrompt,
      userPrompt: finalPromptCheck.sanitized,
    };

    const req = {
      sanitizedBundle: sanitized,
      redactionReport: report,
      prompt: safePrompt,
      ...(options.tone ? { tone: options.tone as DraftTone } : {}),
    };

    try {
      const draft = await this.provider.generateBugDraft(req);
      return {
        draft,
        providerId: this.provider.id,
        promptVersion: safePrompt.version,
        usedFallback: false,
        latencyMs: Date.now() - started,
        estimatedTokens: safePrompt.estimatedTokens,
      };
    } catch (err) {
      if (options.enableFallbackToMock === false || this.provider.id === 'mock') {
        throw err;
      }
      const fallbackDraft = await this.fallback.generateBugDraft(req);
      return {
        draft: fallbackDraft,
        providerId: 'mock',
        promptVersion: safePrompt.version,
        usedFallback: true,
        fallbackReason: err instanceof Error ? err.message : String(err),
        latencyMs: Date.now() - started,
        estimatedTokens: safePrompt.estimatedTokens,
      };
    }
  }
}
