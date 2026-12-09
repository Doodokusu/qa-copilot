import type { BugDraft } from '@qa-copilot/jira-kit';
import { buildSessionSummaryPrompt, type SessionReport } from '@qa-copilot/prompts';
import { assertNotTruncated, fetchWithResilience } from '../http-utils.js';
import { readProviderUsage } from '../usage.js';
import { GEMINI_API_LABEL, throwIfNotOk } from '../errors.js';
import { extractBase64FromDataUrl, parseJsonBugDraft, parseJsonSessionReport } from '../json-guard.js';
import {
  DEFAULT_GEMINI_API_MODEL,
  type FetchLike,
  type GenerateBugDraftRequest,
  type LlmProvider,
  type LlmRequestControlOptions,
  type ProviderHealth,
  type SummarizeSessionRequest,
} from '../types.js';

export interface GeminiApiConfig {
  model?: string; // ör. gemini-3.5-flash-lite
  apiKey: string;
  baseUrl?: string;
  fetchImpl?: FetchLike;
  timeoutMs?: number | undefined;
  maxRetries?: number | undefined;
  retryBaseDelayMs?: number | undefined;
}

interface GeminiCandidate {
  finishReason?: string | null;
  content?: { parts?: Array<{ text?: string }> };
}

/**
 * Kişisel / Genel Kullanım Google AI Studio (Gemini API) Adaptörü.
 * Kurumsal Vertex AI'dan farklı olarak doğrudan AI Studio API anahtarı ile çalışır.
 */
export class GeminiApiProvider implements LlmProvider {
  readonly id = 'gemini-api' as const;
  private readonly cfg: {
    model: string;
    apiKey: string;
    baseUrl: string;
    fetchImpl: FetchLike;
    timeoutMs?: number | undefined;
    maxRetries?: number | undefined;
    retryBaseDelayMs?: number | undefined;
  };

  constructor(config: GeminiApiConfig) {
    this.cfg = {
      model: config.model ?? DEFAULT_GEMINI_API_MODEL,
      apiKey: config.apiKey,
      baseUrl: (config.baseUrl ?? 'https://generativelanguage.googleapis.com/v1beta').replace(/\/+$/, ''),
      fetchImpl: config.fetchImpl ?? fetch,
      timeoutMs: config.timeoutMs,
      maxRetries: config.maxRetries,
      retryBaseDelayMs: config.retryBaseDelayMs,
    };
  }

  private get url(): string {
    const url = new URL(this.cfg.baseUrl);
    url.hash = '';
    const prefix = url.pathname.replace(/\/+$/, '');
    url.pathname = `${prefix}/models/${encodeURIComponent(this.cfg.model)}:generateContent`;
    return url.toString();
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
    const parts: Array<Record<string, unknown>> = [{ text: req.prompt.userPrompt }];
    for (const dataUrl of req.prompt.screenshotDataUrls) {
      const parsed = extractBase64FromDataUrl(dataUrl);
      if (parsed) parts.push({ inlineData: { mimeType: parsed.mimeType, data: parsed.data } });
    }

    const res = await fetchWithResilience(
      this.url,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': this.cfg.apiKey,
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: req.prompt.systemPrompt }] },
          contents: [{ role: 'user', parts }],
          generationConfig: { temperature: 0.1, responseMimeType: 'application/json' },
        }),
      },
      this.resilienceOptions(req),
    );

    await throwIfNotOk(res, GEMINI_API_LABEL, [this.cfg.apiKey]);
    const data = (await res.json()) as { candidates?: GeminiCandidate[] };
    req.onUsage?.({
      ...readProviderUsage('gemini', data),
      ...(data.candidates?.[0]?.finishReason ? { finishReason: data.candidates[0].finishReason } : {}),
    });
    const candidate = data.candidates?.[0];
    assertNotTruncated(candidate?.finishReason, ['MAX_TOKENS'], this.id);
    const text = candidate?.content?.parts?.[0]?.text;
    if (!text) throw new Error('Gemini API boş yanıt döndürdü.');
    return parseJsonBugDraft(text);
  }

  async summarizeSession(req: SummarizeSessionRequest): Promise<SessionReport> {
    const built = buildSessionSummaryPrompt(req.charterTitle, req.bundles, req.notes);
    const res = await fetchWithResilience(
      this.url,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': this.cfg.apiKey },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: built.systemPrompt }] },
          contents: [{ role: 'user', parts: [{ text: built.userPrompt }] }],
          generationConfig: { temperature: 0.1, responseMimeType: 'application/json' },
        }),
      },
      this.resilienceOptions(req),
    );
    await throwIfNotOk(res, GEMINI_API_LABEL, [this.cfg.apiKey]);
    const data = (await res.json()) as { candidates?: GeminiCandidate[] };
    req.onUsage?.({
      ...readProviderUsage('gemini', data),
      ...(data.candidates?.[0]?.finishReason ? { finishReason: data.candidates[0].finishReason } : {}),
    });
    const candidate = data.candidates?.[0];
    assertNotTruncated(candidate?.finishReason, ['MAX_TOKENS'], this.id);
    const text = candidate?.content?.parts?.[0]?.text;
    if (!text) throw new Error('Gemini API boş yanıt döndürdü.');
    return parseJsonSessionReport(text, {
      charterTitle: req.charterTitle,
      bugsCapturedCount: req.bundles.length,
    });
  }

  /** Bağlantı testi: küçük, kanıtsız, JSON-modsuz tek istek. */
  async ping(req: LlmRequestControlOptions = {}): Promise<void> {
    const res = await fetchWithResilience(
      this.url,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': this.cfg.apiKey },
        body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: 'Yalnızca OK yaz.' }] }] }),
      },
      this.resilienceOptions(req),
    );
    await throwIfNotOk(res, GEMINI_API_LABEL, [this.cfg.apiKey]);
  }

  async healthCheck(): Promise<ProviderHealth> {
    const ok = Boolean(this.cfg.apiKey && this.cfg.model);
    return {
      ok,
      providerId: this.id,
      message: ok ? `Gemini API (${this.cfg.model}) hazır.` : 'Google AI Studio API anahtarı gerekir.',
    };
  }
}
