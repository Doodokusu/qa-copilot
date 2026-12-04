import type { EvidenceBundle } from '@qa-copilot/core';
import type { DraftTone } from '@qa-copilot/jira-kit';
import { buildBugDraftPrompt, type BuildBugPromptOptions } from '@qa-copilot/prompts';
import { redactEvidenceBundle, redactText, type RedactionOptions } from '@qa-copilot/redaction';
import { sanitizeBugDraftOutput, sanitizeSessionReportOutput } from './json-guard.js';
import { MockLlmProvider } from './providers/mock.js';
import type {
  BugDraftGenerationResult,
  LlmProvider,
  LlmRequestControlOptions,
  SessionSummaryResult,
} from './types.js';

export interface ResilientLlmClientOptions {
  timeoutMs?: number | undefined;
  maxRetries?: number | undefined;
  retryBaseDelayMs?: number | undefined;
}

export interface GenerateDraftPipelineOptions
  extends BuildBugPromptOptions,
    LlmRequestControlOptions {
  redactionOptions?: RedactionOptions;
  enableFallbackToMock?: boolean;
}

export interface SummarizeSessionPipelineOptions extends LlmRequestControlOptions {
  redactionOptions?: RedactionOptions;
  enableFallbackToMock?: boolean;
}

function pickControlOptions(
  reqOpts: LlmRequestControlOptions,
  defaults: ResilientLlmClientOptions,
): LlmRequestControlOptions {
  const timeoutMs = reqOpts.timeoutMs ?? defaults.timeoutMs;
  const maxRetries = reqOpts.maxRetries ?? defaults.maxRetries;
  const retryBaseDelayMs = reqOpts.retryBaseDelayMs ?? defaults.retryBaseDelayMs;
  return {
    ...(reqOpts.signal !== undefined ? { signal: reqOpts.signal } : {}),
    ...(timeoutMs !== undefined ? { timeoutMs } : {}),
    ...(maxRetries !== undefined ? { maxRetries } : {}),
    ...(retryBaseDelayMs !== undefined ? { retryBaseDelayMs } : {}),
  };
}

/**
 * ResilientLlmClient — Güvenli ve Kesintisiz Üretim Hattı
 *
 * Sırasıyla şunları garanti eder:
 * 1. Gönderimden önce her paketi @qa-copilot/redaction ile yerel maskeler.
 * 2. Prompt'u <UNTRUSTED_EVIDENCE> sınırlarıyla kurar ve son savunma PII taramasından geçirir.
 * 3. Seçili kurumsal LLM sağlayıcısını çağırıp Zod şemasıyla doğrular; çıktıda `evidenceRefs`
 *    gerçek ID'lerle kesiştirilir, `redactionsApplied` yerel rapordan atanır ve tüm metin alanları
 *    PII sızıntısına karşı yeniden maskelenir.
 * 4. Ağ hatası, zaman aşımı, kesilmiş çıktı veya bozuk JSON olursa kullanıcıyı yarı yolda bırakmadan
 *    otomatik olarak MockLlmProvider yedeğine düşer (Graceful Degradation). Kullanıcı iptali
 *    (`AbortSignal`) asla yutulmaz.
 */
export class ResilientLlmClient {
  private readonly fallback = new MockLlmProvider();

  constructor(
    private readonly provider: LlmProvider,
    private readonly clientOptions: ResilientLlmClientOptions = {},
  ) {}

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
      ...pickControlOptions(options, this.clientOptions),
    };

    try {
      const rawDraft = await this.provider.generateBugDraft(req);
      const draft = sanitizeBugDraftOutput(rawDraft, sanitized, report, options.redactionOptions);
      return {
        draft,
        providerId: this.provider.id,
        promptVersion: safePrompt.version,
        usedFallback: false,
        latencyMs: Date.now() - started,
        estimatedTokens: safePrompt.estimatedTokens,
      };
    } catch (err) {
      if (
        options.signal?.aborted ||
        options.enableFallbackToMock === false ||
        this.provider.id === 'mock'
      ) {
        throw err;
      }
      const rawFallback = await this.fallback.generateBugDraft(req);
      const fallbackDraft = sanitizeBugDraftOutput(
        rawFallback,
        sanitized,
        report,
        options.redactionOptions,
      );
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

  /**
   * Oturum özeti: bundle'lar, notlar ve charter başlığı sağlayıcıya gitmeden ÖNCE yerelde maskelenir;
   * sağlayıcı çıktısı da PII ve şema sınırlarına karşı temizlenir.
   * Sağlayıcı hata verirse Mock özetine düşer (kullanıcı iptali hariç).
   */
  async summarizeSessionFromRaw(
    charterTitle: string,
    rawBundles: EvidenceBundle[],
    rawNotes: string[],
    options: SummarizeSessionPipelineOptions = {},
  ): Promise<SessionSummaryResult> {
    const started = Date.now();
    const req = {
      sanitized: true as const,
      charterTitle: redactText(charterTitle, options.redactionOptions).sanitized,
      bundles: rawBundles.map((b) => redactEvidenceBundle(b, options.redactionOptions).sanitized),
      notes: rawNotes.map((n) => redactText(n, options.redactionOptions).sanitized),
      ...pickControlOptions(options, this.clientOptions),
    };

    try {
      const rawReport = await this.provider.summarizeSession(req);
      const report = sanitizeSessionReportOutput(
        { ...rawReport, bugsCapturedCount: rawBundles.length },
        options.redactionOptions,
      );
      return {
        report,
        providerId: this.provider.id,
        usedFallback: false,
        latencyMs: Date.now() - started,
      };
    } catch (err) {
      if (
        options.signal?.aborted ||
        options.enableFallbackToMock === false ||
        this.provider.id === 'mock'
      ) {
        throw err;
      }
      const rawFallback = await this.fallback.summarizeSession(req);
      const report = sanitizeSessionReportOutput(rawFallback, options.redactionOptions);
      return {
        report,
        providerId: 'mock',
        usedFallback: true,
        fallbackReason: err instanceof Error ? err.message : String(err),
        latencyMs: Date.now() - started,
      };
    }
  }
}
