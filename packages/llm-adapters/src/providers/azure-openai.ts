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

export interface AzureOpenAiConfig {
  endpoint: string; // ör. https://kurum-ai.openai.azure.com
  deploymentName: string; // ör. gpt-4o-qa
  apiVersion?: string;
  apiKey: string;
  fetchImpl?: FetchLike;
}

/**
 * Kurumsal Azure OpenAI Adaptörü (Chat Completions + JSON Mode + Vision).
 */
export class AzureOpenAiProvider implements LlmProvider {
  readonly id = 'azure-openai' as const;
  private readonly cfg: Required<Omit<AzureOpenAiConfig, 'fetchImpl'>> & { fetchImpl: FetchLike };

  constructor(config: AzureOpenAiConfig) {
    this.cfg = {
      endpoint: config.endpoint.replace(/\/+$/, ''),
      deploymentName: config.deploymentName,
      apiVersion: config.apiVersion ?? '2024-10-21',
      apiKey: config.apiKey,
      fetchImpl: config.fetchImpl ?? fetch,
    };
  }

  private get url(): string {
    return `${this.cfg.endpoint}/openai/deployments/${encodeURIComponent(this.cfg.deploymentName)}/chat/completions?api-version=${encodeURIComponent(this.cfg.apiVersion)}`;
  }

  async generateBugDraft(req: GenerateBugDraftRequest): Promise<BugDraft> {
    const userContent: Array<Record<string, unknown>> = [
      { type: 'text', text: req.prompt.userPrompt },
      ...req.prompt.screenshotDataUrls.map((url) => ({
        type: 'image_url',
        image_url: { url, detail: 'low' },
      })),
    ];

    const res = await this.cfg.fetchImpl(this.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'api-key': this.cfg.apiKey,
      },
      body: JSON.stringify({
        temperature: 0.1,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: req.prompt.systemPrompt },
          { role: 'user', content: userContent },
        ],
      }),
    });

    if (!res.ok) {
      throw new Error(`Azure OpenAI HTTP ${res.status}`);
    }

    const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const text = data.choices?.[0]?.message?.content;
    if (!text) throw new Error('Azure OpenAI boş yanıt döndürdü.');
    return parseAndValidateBugDraftJson(text);
  }

  async summarizeSession(req: SummarizeSessionRequest): Promise<SessionReport> {
    const built = buildSessionSummaryPrompt(req.charterTitle, req.bundles, req.notes);
    const res = await this.cfg.fetchImpl(this.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'api-key': this.cfg.apiKey },
      body: JSON.stringify({
        temperature: 0.1,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: built.systemPrompt },
          { role: 'user', content: built.userPrompt },
        ],
      }),
    });
    if (!res.ok) throw new Error(`Azure OpenAI HTTP ${res.status}`);
    const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const text = data.choices?.[0]?.message?.content ?? '';
    return SessionReportSchema.parse(JSON.parse(text));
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
