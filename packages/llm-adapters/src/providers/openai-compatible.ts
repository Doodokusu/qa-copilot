import type { BugDraft } from '@qa-copilot/jira-kit';
import { SessionReportSchema, buildSessionSummaryPrompt, type SessionReport } from '@qa-copilot/prompts';
import { parseAndValidateBugDraftJson } from '../json-guard.js';
import type {
  FetchLike,
  GenerateBugDraftRequest,
  LlmProvider,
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
    if (this.cfg.baseUrl.endsWith('/chat/completions')) return this.cfg.baseUrl;
    return `${this.cfg.baseUrl}/chat/completions`;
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

    const res = await this.cfg.fetchImpl(this.url, {
      method: 'POST',
      headers: this.buildHeaders(),
      body: JSON.stringify({
        model: this.cfg.model,
        temperature: 0.1,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: req.prompt.systemPrompt },
          { role: 'user', content: userContent },
        ],
      }),
    });

    if (!res.ok) throw new Error(`${this.id} HTTP ${res.status}`);
    const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const text = data.choices?.[0]?.message?.content;
    if (!text) throw new Error(`${this.id} boş yanıt döndürdü.`);
    return parseAndValidateBugDraftJson(text);
  }

  async summarizeSession(req: SummarizeSessionRequest): Promise<SessionReport> {
    const built = buildSessionSummaryPrompt(req.charterTitle, req.bundles, req.notes);
    const res = await this.cfg.fetchImpl(this.url, {
      method: 'POST',
      headers: this.buildHeaders(),
      body: JSON.stringify({
        model: this.cfg.model,
        temperature: 0.1,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: built.systemPrompt },
          { role: 'user', content: built.userPrompt },
        ],
      }),
    });
    if (!res.ok) throw new Error(`${this.id} HTTP ${res.status}`);
    const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const text = data.choices?.[0]?.message?.content ?? '';
    return SessionReportSchema.parse(JSON.parse(text));
  }

  async healthCheck(): Promise<ProviderHealth> {
    const needsKey = this.id !== 'ollama';
    const ok = Boolean(this.cfg.baseUrl && this.cfg.model && (!needsKey || this.cfg.apiKey));
    return {
      ok,
      providerId: this.id,
      message: ok ? `${this.id} (${this.cfg.model}) hazır.` : `${this.id} için endpoint, model ve token gerekir.`,
    };
  }
}
