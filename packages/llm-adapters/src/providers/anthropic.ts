import type { BugDraft } from '@qa-copilot/jira-kit';
import { buildSessionSummaryPrompt, type SessionReport } from '@qa-copilot/prompts';
import {
  ADAPTIVE_DRAFT_MAX_OUTPUT_TOKENS,
  ADAPTIVE_SUMMARY_MAX_OUTPUT_TOKENS,
  DRAFT_MAX_OUTPUT_TOKENS,
  SUMMARY_MAX_OUTPUT_TOKENS,
  assertNotTruncated,
  fetchWithResilience,
} from '../http-utils.js';
import { readProviderUsage } from '../usage.js';
import { isAdaptiveThinkingClaude } from '../claude-models.js';
import { throwIfNotOk } from '../errors.js';
import { extractBase64FromDataUrl, parseJsonBugDraft, parseJsonSessionReport } from '../json-guard.js';
import type {
  FetchLike,
  GenerateBugDraftRequest,
  LlmProvider,
  LlmRequestControlOptions,
  ProviderHealth,
  SummarizeSessionRequest,
} from '../types.js';

export interface AnthropicMessagesConfig {
  providerId?: 'anthropic' | 'azure-claude';
  endpoint?: string; // Varsayılan: https://api.anthropic.com/v1/messages | Azure Foundry: https://<res>.services.ai.azure.com/anthropic/v1/messages
  model: string;
  apiKey: string;
  anthropicVersion?: string;
  useBearerAuth?: boolean; // Bazı kurumsal Azure AI Foundry gateway'leri Bearer tercih eder
  fetchImpl?: FetchLike;
  timeoutMs?: number | undefined;
  maxRetries?: number | undefined;
  retryBaseDelayMs?: number | undefined;
}

interface AnthropicResponse {
  stop_reason?: string | null;
  content?: Array<{ type?: string; text?: string }>;
}

/** Etkin adresi sorgu dizesini koruyarak normalize eder (sondaki eğik çizgi ve #parça temizlenir). */
function normalizeDirectAnthropicEndpoint(endpoint: string): string {
  const url = new URL(endpoint);
  url.hash = '';
  const cleanPath = url.pathname.replace(/\/+$/, '');
  return `${url.origin}${cleanPath}${url.search}`;
}

/**
 * Anthropic Messages API Adaptörü — hem doğrudan Anthropic API hem de
 * Azure AI Foundry üzerinde çalışan Azure Claude için tek ortak çekirdek.
 */
export class AnthropicMessagesProvider implements LlmProvider {
  readonly id: 'anthropic' | 'azure-claude';
  private readonly cfg: {
    providerId: 'anthropic' | 'azure-claude';
    endpoint: string;
    model: string;
    apiKey: string;
    anthropicVersion: string;
    useBearerAuth: boolean;
    fetchImpl: FetchLike;
    timeoutMs?: number | undefined;
    maxRetries?: number | undefined;
    retryBaseDelayMs?: number | undefined;
  };

  constructor(config: AnthropicMessagesConfig) {
    this.id = config.providerId ?? 'anthropic';
    this.cfg = {
      providerId: this.id,
      endpoint: normalizeDirectAnthropicEndpoint(config.endpoint ?? 'https://api.anthropic.com/v1/messages'),
      model: config.model,
      apiKey: config.apiKey,
      anthropicVersion: config.anthropicVersion ?? '2023-06-01',
      useBearerAuth: config.useBearerAuth ?? false,
      fetchImpl: config.fetchImpl ?? fetch,
      timeoutMs: config.timeoutMs,
      maxRetries: config.maxRetries,
      retryBaseDelayMs: config.retryBaseDelayMs,
    };
  }

  /**
   * Neden `temperature` yok: Sonnet 5/5.5 varsayılan dışı örnekleme değerini, Opus 4.7+ her değeri 400 ile
   * reddeder; eski modellerde alanı göndermemek zararsızdır. Yapısal JSON çıkarımı için düşük düşünme
   * düzeyi yeterlidir; yanıt süresi ve token harcaması düşer.
   */
  private get adaptive(): boolean {
    return isAdaptiveThinkingClaude(this.cfg.model);
  }

  private outputConfig(): Record<string, unknown> {
    return this.adaptive ? { output_config: { effort: 'low' } } : {};
  }

  private buildHeaders(): Record<string, string> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'anthropic-version': this.cfg.anthropicVersion,
    };
    if (this.cfg.useBearerAuth) {
      headers['Authorization'] = `Bearer ${this.cfg.apiKey}`;
    } else {
      headers['x-api-key'] = this.cfg.apiKey;
    }
    return headers;
  }

  private resilienceOptions(req: LlmRequestControlOptions) {
    return {
      fetchImpl: this.cfg.fetchImpl,
      signal: req.signal,
      timeoutMs: req.timeoutMs ?? this.cfg.timeoutMs,
      maxRetries: req.maxRetries ?? this.cfg.maxRetries,
      retryBaseDelayMs: req.retryBaseDelayMs ?? this.cfg.retryBaseDelayMs,
      onAttempt: req.onAttempt,
    };
  }

  async generateBugDraft(req: GenerateBugDraftRequest): Promise<BugDraft> {
    const content: Array<Record<string, unknown>> = [{ type: 'text', text: req.prompt.userPrompt }];
    for (const dataUrl of req.prompt.screenshotDataUrls) {
      const parsed = extractBase64FromDataUrl(dataUrl);
      if (parsed) {
        content.push({
          type: 'image',
          source: { type: 'base64', media_type: parsed.mimeType, data: parsed.data },
        });
      }
    }

    const res = await fetchWithResilience(
      this.cfg.endpoint,
      {
        method: 'POST',
        headers: this.buildHeaders(),
        body: JSON.stringify({
          model: this.cfg.model,
          max_tokens: this.adaptive ? ADAPTIVE_DRAFT_MAX_OUTPUT_TOKENS : DRAFT_MAX_OUTPUT_TOKENS,
          ...this.outputConfig(),
          system: req.prompt.systemPrompt,
          messages: [{ role: 'user', content }],
        }),
      },
      this.resilienceOptions(req),
    );

    await throwIfNotOk(res, this.id, [this.cfg.apiKey]);
    const data = (await res.json()) as AnthropicResponse;
    req.onUsage?.({ ...readProviderUsage('anthropic', data), ...(data.stop_reason ? { finishReason: data.stop_reason } : {}) });
    assertNotTruncated(data.stop_reason, ['max_tokens'], this.id);
    const text = data.content?.find((c) => c.type === 'text')?.text ?? data.content?.[0]?.text;
    if (!text) throw new Error(`${this.id} boş yanıt döndürdü.`);
    return parseJsonBugDraft(text);
  }

  async summarizeSession(req: SummarizeSessionRequest): Promise<SessionReport> {
    const built = buildSessionSummaryPrompt(req.charterTitle, req.bundles, req.notes);
    const res = await fetchWithResilience(
      this.cfg.endpoint,
      {
        method: 'POST',
        headers: this.buildHeaders(),
        body: JSON.stringify({
          model: this.cfg.model,
          max_tokens: this.adaptive ? ADAPTIVE_SUMMARY_MAX_OUTPUT_TOKENS : SUMMARY_MAX_OUTPUT_TOKENS,
          ...this.outputConfig(),
          system: built.systemPrompt,
          messages: [{ role: 'user', content: built.userPrompt }],
        }),
      },
      this.resilienceOptions(req),
    );
    await throwIfNotOk(res, this.id, [this.cfg.apiKey]);
    const data = (await res.json()) as AnthropicResponse;
    req.onUsage?.({ ...readProviderUsage('anthropic', data), ...(data.stop_reason ? { finishReason: data.stop_reason } : {}) });
    assertNotTruncated(data.stop_reason, ['max_tokens'], this.id);
    const text = data.content?.find((c) => c.type === 'text')?.text ?? data.content?.[0]?.text;
    if (!text) throw new Error(`${this.id} boş yanıt döndürdü.`);
    return parseJsonSessionReport(text, {
      charterTitle: req.charterTitle,
      bugsCapturedCount: req.bundles.length,
    });
  }

  /** Bağlantı testi: küçük, kanıtsız tek istek (max_tokens Anthropic'te zorunlu). */
  async ping(req: LlmRequestControlOptions = {}): Promise<void> {
    const res = await fetchWithResilience(
      this.cfg.endpoint,
      {
        method: 'POST',
        headers: this.buildHeaders(),
        body: JSON.stringify({
          model: this.cfg.model,
          max_tokens: 8,
          messages: [{ role: 'user', content: 'Yalnızca OK yaz.' }],
        }),
      },
      this.resilienceOptions(req),
    );
    await throwIfNotOk(res, this.id, [this.cfg.apiKey]);
  }

  async healthCheck(): Promise<ProviderHealth> {
    const ok = Boolean(this.cfg.endpoint && this.cfg.model && this.cfg.apiKey);
    return {
      ok,
      providerId: this.id,
      message: ok ? `${this.id} (${this.cfg.model}) hazır.` : `${this.id} için sunucu adresi, model ve API anahtarı gerekir.`,
    };
  }
}
