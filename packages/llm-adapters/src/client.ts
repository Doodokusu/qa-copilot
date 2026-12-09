import type { EvidenceBundle } from '@qa-copilot/core';
import type { DraftTone } from '@qa-copilot/jira-kit';
import { buildBugDraftPrompt, type BuildBugPromptOptions } from '@qa-copilot/prompts';
import { redactEvidenceBundle, redactText, type RedactionOptions } from '@qa-copilot/redaction';
import { finalizePromptForModel } from './final-prompt.js';
import { LlmUserFacingError, explainLlmError, type LlmFailureInfo } from './errors.js';
import { sanitizeBugDraftOutput, sanitizeSessionReportOutput } from './json-guard.js';
import { MockLlmProvider } from './providers/mock.js';
import { createUsageCollector, type LlmUsage } from './usage.js';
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
 * Hata sonrası karar: kullanıcı iptali / Mock / yedek kapalı → ham hata. Kalıcı yapılandırma hatası
 * (anahtar, model, adres) → Türkçe, sır içermeyen `LlmUserFacingError` (sessiz Mock yanıltıcı olurdu).
 * Geçici hata (kota, kesinti, zaman aşımı, bozuk çıktı) → Mock yedeği için sınıflandırılmış bilgi döner.
 */
function failureForFallback(
  err: unknown,
  providerId: string,
  options: { signal?: AbortSignal | undefined; enableFallbackToMock?: boolean | undefined },
): LlmFailureInfo {
  if (options.signal?.aborted || options.enableFallbackToMock === false || providerId === 'mock') {
    throw err;
  }
  const info = explainLlmError(err);
  if (info.permanent) throw new LlmUserFacingError(info.message, info.kind, err);
  return info;
}

/**
 * ResilientLlmClient — Güvenli ve Kesintisiz Üretim Hattı
 *
 * Sırasıyla şunları garanti eder:
 * 1. Gönderimden önce her paketi @qa-copilot/redaction ile yerel maskeler.
 * 2. Prompt'u <UNTRUSTED_EVIDENCE> sınırlarıyla kurar ve son savunma PII taramasından geçirir.
 * 3. Seçili kurumsal LLM sağlayıcısını çağırıp Zod şemasıyla doğrular; çıktıda `evidenceRefs`
 *    yalnızca modele gerçekten gönderilen ID'lerle kesiştirilir (yerel yedek taslakta tüm paket), `redactionsApplied` yerel rapordan atanır ve tüm metin alanları
 *    PII sızıntısına karşı yeniden maskelenir.
 * 4. Geçici hata (ağ, kota, kesinti, zaman aşımı, kesilmiş/bozuk çıktı) olursa kullanıcıyı yarı yolda
 *    bırakmadan MockLlmProvider yedeğine düşer (Graceful Degradation) ve NEDENİ (`fallbackKind`/
 *    `fallbackMessage`) sonuca yazar. Kalıcı yapılandırma hatası (401/403/404) sessizce yutulmaz:
 *    `LlmUserFacingError` fırlatılır. Kullanıcı iptali (`AbortSignal`) asla yutulmaz.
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

    // Son savunma hattı: prompt içinden tek bir maskelenmemiş PII geçemediğini doğrula.
    // Uzak model yalnızca son maskelemeden sonra kanıt JSON'unda hâlâ duran kimliklere referans verebilir
    // (ekip kuralı bir kimliği maskelediyse model onu görmedi). Mock sağlayıcı istemi okumaz, yerel taslağı
    // tüm paketten kurar; onun referansları tüm paketle doğrulanır.
    const finalized = finalizePromptForModel(builtPrompt, options.redactionOptions);
    const safePrompt = finalized.prompt;
    const sentIds = this.provider.id === 'mock' ? undefined : new Set(finalized.sentEvidenceIds);

    const usage = createUsageCollector();
    const req = {
      sanitizedBundle: sanitized,
      redactionReport: report,
      prompt: safePrompt,
      ...(options.tone ? { tone: options.tone as DraftTone } : {}),
      ...pickControlOptions(options, this.clientOptions),
      onAttempt: usage.onAttempt,
      onUsage: usage.onUsage,
    };

    try {
      const rawDraft = await this.provider.generateBugDraft(req);
      const draft = sanitizeBugDraftOutput(rawDraft, sanitized, report, options.redactionOptions, sentIds);
      return {
        draft,
        providerId: this.provider.id,
        promptVersion: safePrompt.version,
        usedFallback: false,
        latencyMs: Date.now() - started,
        estimatedTokens: safePrompt.estimatedTokens,
        ...withUsage(usage.result()),
      };
    } catch (err) {
      const info = failureForFallback(err, this.provider.id, options);
      const remoteUsage = usage.result();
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
        fallbackKind: info.kind,
        fallbackMessage: info.message,
        latencyMs: Date.now() - started,
        estimatedTokens: safePrompt.estimatedTokens,
        ...withUsage(remoteUsage),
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
    const usage = createUsageCollector();
    const req = {
      sanitized: true as const,
      charterTitle: redactText(charterTitle, options.redactionOptions).sanitized,
      bundles: rawBundles.map((b) => redactEvidenceBundle(b, options.redactionOptions).sanitized),
      notes: rawNotes.map((n) => redactText(n, options.redactionOptions).sanitized),
      ...pickControlOptions(options, this.clientOptions),
      onAttempt: usage.onAttempt,
      onUsage: usage.onUsage,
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
        ...withUsage(usage.result()),
      };
    } catch (err) {
      const info = failureForFallback(err, this.provider.id, options);
      const remoteUsage = usage.result();
      const rawFallback = await this.fallback.summarizeSession(req);
      const report = sanitizeSessionReportOutput(rawFallback, options.redactionOptions);
      return {
        report,
        providerId: 'mock',
        usedFallback: true,
        fallbackReason: err instanceof Error ? err.message : String(err),
        fallbackKind: info.kind,
        fallbackMessage: info.message,
        latencyMs: Date.now() - started,
        ...withUsage(remoteUsage),
      };
    }
  }
}

/** `exactOptionalPropertyTypes`: kullanım yoksa alan hiç yazılmaz. */
function withUsage(usage: LlmUsage | undefined): { usage?: LlmUsage } {
  return usage ? { usage } : {};
}
