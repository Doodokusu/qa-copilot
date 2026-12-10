import type { BugDraft } from '@qa-copilot/jira-kit';
import { buildSessionSummaryPrompt, type SessionReport } from '@qa-copilot/prompts';
import { assertNotTruncated, fetchWithResilience } from '../http-utils.js';
import { readProviderUsage } from '../usage.js';
import { completeOpenAiEndpoint } from '../llm-url.js';
import { DEFAULT_TEMPERATURE, omitsTemperature, sendWithTemperatureFallback } from '../sampling.js';
import { throwIfNotOk } from '../errors.js';
import { parseJsonBugDraft, parseJsonSessionReport } from '../json-guard.js';
import type {
  FetchLike,
  GenerateBugDraftRequest,
  LlmProvider,
  LlmRequestControlOptions,
  ProviderHealth,
  SummarizeSessionRequest,
} from '../types.js';

export type OpenAiCompatibleId = 'github-models' | 'openai' | 'ollama' | 'openai-compatible';

export interface OpenAiCompatibleConfig {
  providerId: OpenAiCompatibleId;
  baseUrl: string; // ör. https://models.github.ai/inference | https://api.openai.com/v1 | http://localhost:11434/v1
  model: string;
  apiKey?: string; // Ollama / LM Studio lokal modda zorunlu değildir
  extraHeaders?: Record<string, string>;
  fetchImpl?: FetchLike;
  timeoutMs?: number | undefined;
  maxRetries?: number | undefined;
  retryBaseDelayMs?: number | undefined;
}

interface OpenAiChoice {
  finish_reason?: string | null;
  message?: { content?: string };
}

/**
 * Evrensel OpenAI-Uyumlu Adaptör.
 * Tek temiz kod tabanıyla şunların tamamını destekler:
 * - GitHub Models (GitHub PAT / Copilot ekosistemi)
 * - OpenAI API
 * - Yerel Ollama & LM Studio (%100 offline, sıfır maliyet)
 * - OpenRouter, vLLM, LiteLLM ve kurum içi OpenAI-uyumlu gateway'ler
 */
export class OpenAiCompatibleProvider implements LlmProvider {
  readonly id: OpenAiCompatibleId;
  private readonly cfg: OpenAiCompatibleConfig & { fetchImpl: FetchLike };

  constructor(config: OpenAiCompatibleConfig) {
    this.id = config.providerId;
    this.cfg = {
      ...config,
      baseUrl: config.baseUrl.replace(/\/+$/, ''),
      fetchImpl: config.fetchImpl ?? fetch,
    };
  }

  private get url(): string {
    return completeOpenAiEndpoint(this.cfg.baseUrl);
  }

  private buildHeaders(): Record<string, string> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...this.cfg.extraHeaders,
    };
    if (this.cfg.apiKey) {
      headers['Authorization'] = `Bearer ${this.cfg.apiKey}`;
    }
    if (this.id === 'github-models') {
      headers['Accept'] = 'application/vnd.github+json';
    }
    return headers;
  }

  /**
   * JSON isteğini gönderir. Yeni Claude'lar (OpenRouter/LiteLLM) ve GPT-5 / o-serisi `temperature` değerini 400 ile
   * reddeder: tanınan modelde hiç gönderilmez, tanınmayan adda sunucu reddederse bir kez sıcaklıksız yeniden denenir.
   */
  private postJson(body: Record<string, unknown>, req: LlmRequestControlOptions): Promise<Response> {
    return sendWithTemperatureFallback(
      (withTemperature) => fetchWithResilience(
        this.url,
        {
          method: 'POST',
          headers: this.buildHeaders(),
          body: JSON.stringify({
            model: this.cfg.model,
            ...(withTemperature ? { temperature: DEFAULT_TEMPERATURE } : {}),
            ...body,
          }),
        },
        this.resilienceOptions(req),
      ),
      !omitsTemperature(this.cfg.model),
    );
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
    const hasImages = req.prompt.screenshotDataUrls.length > 0 && this.id !== 'ollama';
    const userContent = hasImages
      ? [
          { type: 'text', text: req.prompt.userPrompt },
          ...req.prompt.screenshotDataUrls.map((url) => ({
            type: 'image_url',
            image_url: { url, detail: 'low' },
          })),
        ]
      : req.prompt.userPrompt;

    const res = await this.postJson(
      {
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: req.prompt.systemPrompt },
          { role: 'user', content: userContent },
        ],
      },
      req,
    );

    await throwIfNotOk(res, this.id, [this.cfg.apiKey]);
    const data = (await res.json()) as { choices?: OpenAiChoice[] };
    const choice = data.choices?.[0];
    req.onUsage?.({ ...readProviderUsage('openai', data), ...(choice?.finish_reason ? { finishReason: choice.finish_reason } : {}) });
    assertNotTruncated(choice?.finish_reason, ['length'], this.id);
    const text = choice?.message?.content;
    if (!text) throw new Error(`${this.id} boş yanıt döndürdü.`);
    return parseJsonBugDraft(text);
  }

  async summarizeSession(req: SummarizeSessionRequest): Promise<SessionReport> {
    const built = buildSessionSummaryPrompt(req.charterTitle, req.bundles, req.notes);
    const res = await this.postJson(
      {
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: built.systemPrompt },
          { role: 'user', content: built.userPrompt },
        ],
      },
      req,
    );
    await throwIfNotOk(res, this.id, [this.cfg.apiKey]);
    const data = (await res.json()) as { choices?: OpenAiChoice[] };
    const choice = data.choices?.[0];
    req.onUsage?.({ ...readProviderUsage('openai', data), ...(choice?.finish_reason ? { finishReason: choice.finish_reason } : {}) });
    assertNotTruncated(choice?.finish_reason, ['length'], this.id);
    const text = choice?.message?.content;
    if (!text) throw new Error(`${this.id} boş yanıt döndürdü.`);
    return parseJsonSessionReport(text, {
      charterTitle: req.charterTitle,
      bugsCapturedCount: req.bundles.length,
    });
  }

  /** Bağlantı testi: küçük, kanıtsız, JSON-modsuz tek istek (anahtar + model + adres birlikte doğrulanır). */
  async ping(req: LlmRequestControlOptions = {}): Promise<void> {
    const res = await fetchWithResilience(
      this.url,
      {
        method: 'POST',
        headers: this.buildHeaders(),
        body: JSON.stringify({
          model: this.cfg.model,
          messages: [{ role: 'user', content: 'Yalnızca OK yaz.' }],
        }),
      },
      this.resilienceOptions(req),
    );
    await throwIfNotOk(res, this.id, [this.cfg.apiKey]);
  }

  async healthCheck(): Promise<ProviderHealth> {
    const needsKey = this.id !== 'ollama';
    const ok = Boolean(this.cfg.baseUrl && this.cfg.model && (!needsKey || this.cfg.apiKey));
    return {
      ok,
      providerId: this.id,
      message: ok ? `${this.id} (${this.cfg.model}) hazır.` : `${this.id} için sunucu adresi, model ve API anahtarı gerekir.`,
    };
  }
}
