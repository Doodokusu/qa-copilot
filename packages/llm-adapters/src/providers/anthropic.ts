import type { BugDraft } from '@qa-copilot/jira-kit';
import { SessionReportSchema, buildSessionSummaryPrompt, type SessionReport } from '@qa-copilot/prompts';
import { extractBase64FromDataUrl, parseAndValidateBugDraftJson } from '../json-guard.js';
import type {
  FetchLike,
  GenerateBugDraftRequest,
  LlmProvider,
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
}

/**
 * Anthropic Messages API Adaptörü — hem doğrudan Anthropic API hem de
 * Azure AI Foundry üzerinde çalışan Azure Claude için tek ortak çekirdek.
 */
export class AnthropicMessagesProvider implements LlmProvider {
  readonly id: 'anthropic' | 'azure-claude';
  private readonly cfg: Required<Omit<AnthropicMessagesConfig, 'fetchImpl'>> & { fetchImpl: FetchLike };

  constructor(config: AnthropicMessagesConfig) {
    this.id = config.providerId ?? 'anthropic';
    this.cfg = {
      providerId: this.id,
      endpoint: (config.endpoint ?? 'https://api.anthropic.com/v1/messages').replace(/\/+$/, ''),
      model: config.model,
      apiKey: config.apiKey,
      anthropicVersion: config.anthropicVersion ?? '2023-06-01',
      useBearerAuth: config.useBearerAuth ?? false,
      fetchImpl: config.fetchImpl ?? fetch,
    };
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

    const res = await this.cfg.fetchImpl(this.cfg.endpoint, {
      method: 'POST',
      headers: this.buildHeaders(),
      body: JSON.stringify({
        model: this.cfg.model,
        max_tokens: 2048,
        temperature: 0.1,
        system: req.prompt.systemPrompt,
        messages: [{ role: 'user', content }],
      }),
    });

    if (!res.ok) throw new Error(`${this.id} HTTP ${res.status}`);
    const data = (await res.json()) as {
      content?: Array<{ type?: string; text?: string }>;
    };
    const text = data.content?.find((c) => c.type === 'text')?.text ?? data.content?.[0]?.text;
    if (!text) throw new Error(`${this.id} boş yanıt döndürdü.`);
    return parseAndValidateBugDraftJson(text);
  }

  async summarizeSession(req: SummarizeSessionRequest): Promise<SessionReport> {
    const built = buildSessionSummaryPrompt(req.charterTitle, req.bundles, req.notes);
    const res = await this.cfg.fetchImpl(this.cfg.endpoint, {
      method: 'POST',
      headers: this.buildHeaders(),
      body: JSON.stringify({
        model: this.cfg.model,
        max_tokens: 1024,
        temperature: 0.1,
        system: built.systemPrompt,
        messages: [{ role: 'user', content: built.userPrompt }],
      }),
    });
    if (!res.ok) throw new Error(`${this.id} HTTP ${res.status}`);
    const data = (await res.json()) as { content?: Array<{ text?: string }> };
    const text = data.content?.[0]?.text ?? '';
    return SessionReportSchema.parse(JSON.parse(text));
  }

  async healthCheck(): Promise<ProviderHealth> {
    const ok = Boolean(this.cfg.endpoint && this.cfg.model && this.cfg.apiKey);
    return {
      ok,
      providerId: this.id,
      message: ok ? `${this.id} (${this.cfg.model}) hazır.` : `${this.id} için endpoint, model ve API key gerekir.`,
    };
  }
}
