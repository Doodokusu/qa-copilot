import type { BugDraft } from '@qa-copilot/jira-kit';
import { buildSessionSummaryPrompt, type SessionReport } from '@qa-copilot/prompts';
import { assertNotTruncated, fetchWithResilience } from '../http-utils.js';
import { readProviderUsage } from '../usage.js';
import { DEFAULT_AZURE_OPENAI_API_VERSION } from '../llm-url.js';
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

export interface AzureOpenAiConfig {
  endpoint: string; // ör. https://kurum-ai.openai.azure.com
  deploymentName: string; // ör. gpt-4o-qa
  apiVersion?: string;
  apiKey: string;
  fetchImpl?: FetchLike;
  timeoutMs?: number | undefined;
  maxRetries?: number | undefined;
  retryBaseDelayMs?: number | undefined;
}

interface AzureChoice {
  finish_reason?: string | null;
  message?: { content?: string };
}

/**
 * Kurumsal Azure OpenAI Adaptörü (Chat Completions + JSON Mode + Vision).
 */
export class AzureOpenAiProvider implements LlmProvider {
  readonly id = 'azure-openai' as const;
  private readonly cfg: {
    endpoint: string;
    deploymentName: string;
    apiVersion: string;
    apiKey: string;
    fetchImpl: FetchLike;
    timeoutMs?: number | undefined;
    maxRetries?: number | undefined;
    retryBaseDelayMs?: number | undefined;
  };

  constructor(config: AzureOpenAiConfig) {
    this.cfg = {
      endpoint: config.endpoint.trim(),
      deploymentName: config.deploymentName,
      apiVersion: config.apiVersion ?? DEFAULT_AZURE_OPENAI_API_VERSION,
      apiKey: config.apiKey,
      fetchImpl: config.fetchImpl ?? fetch,
      timeoutMs: config.timeoutMs,
      maxRetries: config.maxRetries,
      retryBaseDelayMs: config.retryBaseDelayMs,
    };
  }

  private get url(): string {
    const url = new URL(this.cfg.endpoint);
    url.hash = '';
    const prefix = url.pathname.replace(/\/+$/, '');
    url.pathname = `${prefix}/openai/deployments/${encodeURIComponent(this.cfg.deploymentName)}/chat/completions`;
    if (!url.searchParams.has('api-version')) {
      url.searchParams.set('api-version', this.cfg.apiVersion);
    }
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

  /**
   * JSON isteğini gönderir. GPT-5 / o-serisi dağıtımları `temperature` değerini 400 ile reddeder: dağıtım adında
   * model geçiyorsa hiç gönderilmez; kurum adı modeli ele vermiyorsa (`qa-prod`) sunucu reddedince bir kez
   * sıcaklıksız yeniden denenir.
   */
  private postJson(body: Record<string, unknown>, req: LlmRequestControlOptions): Promise<Response> {
    return sendWithTemperatureFallback(
      (withTemperature) => fetchWithResilience(
        this.url,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'api-key': this.cfg.apiKey },
          body: JSON.stringify({
            ...(withTemperature ? { temperature: DEFAULT_TEMPERATURE } : {}),
            ...body,
          }),
        },
        this.resilienceOptions(req),
      ),
      !omitsTemperature(this.cfg.deploymentName),
    );
  }

  async generateBugDraft(req: GenerateBugDraftRequest): Promise<BugDraft> {
    const userContent: Array<Record<string, unknown>> = [
      { type: 'text', text: req.prompt.userPrompt },
      ...req.prompt.screenshotDataUrls.map((url) => ({
        type: 'image_url',
        image_url: { url, detail: 'low' },
      })),
    ];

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

    await throwIfNotOk(res, 'Azure OpenAI', [this.cfg.apiKey]);

    const data = (await res.json()) as { choices?: AzureChoice[] };
    const choice = data.choices?.[0];
    req.onUsage?.({ ...readProviderUsage('openai', data), ...(choice?.finish_reason ? { finishReason: choice.finish_reason } : {}) });
    assertNotTruncated(choice?.finish_reason, ['length'], this.id);
    const text = choice?.message?.content;
    if (!text) throw new Error('Azure OpenAI boş yanıt döndürdü.');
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
    await throwIfNotOk(res, 'Azure OpenAI', [this.cfg.apiKey]);
    const data = (await res.json()) as { choices?: AzureChoice[] };
    const choice = data.choices?.[0];
    req.onUsage?.({ ...readProviderUsage('openai', data), ...(choice?.finish_reason ? { finishReason: choice.finish_reason } : {}) });
    assertNotTruncated(choice?.finish_reason, ['length'], this.id);
    const text = choice?.message?.content;
    if (!text) throw new Error('Azure OpenAI boş yanıt döndürdü.');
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
        headers: { 'Content-Type': 'application/json', 'api-key': this.cfg.apiKey },
        body: JSON.stringify({ messages: [{ role: 'user', content: 'Yalnızca OK yaz.' }] }),
      },
      this.resilienceOptions(req),
    );
    await throwIfNotOk(res, 'Azure OpenAI', [this.cfg.apiKey]);
  }

  async healthCheck(): Promise<ProviderHealth> {
    const ok = Boolean(this.cfg.endpoint && this.cfg.deploymentName && this.cfg.apiKey);
    return {
      ok,
      providerId: this.id,
      message: ok ? `Azure OpenAI (${this.cfg.deploymentName}) yapılandırıldı.` : 'Eksik Azure yapılandırması.',
    };
  }
}
