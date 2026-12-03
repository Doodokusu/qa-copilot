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

export interface AwsBedrockConfig {
  region: string; // ör. eu-central-1
  modelId: string; // ör. anthropic.claude-3-7-sonnet-20250219-v1:0 veya amazon.nova-pro-v1:0
  gatewayUrl: string; // Mod 2 BFF proxy (AWS SigV4 imzalama sunucuda yapılır — tarayıcıda IAM secret tutulmaz!)
  gatewayAuthToken?: string;
  fetchImpl?: FetchLike;
}

/**
 * Kurumsal AWS Bedrock Adaptörü (Converse API formatı).
 * Converse API sayesinde Claude, Amazon Nova vb. modeller arasında sıfır kod değişikliğiyle geçiş yapılır.
 */
export class AwsBedrockProvider implements LlmProvider {
  readonly id = 'aws-bedrock' as const;
  private readonly cfg: AwsBedrockConfig & { fetchImpl: FetchLike };

  constructor(config: AwsBedrockConfig) {
    this.cfg = {
      ...config,
      fetchImpl: config.fetchImpl ?? fetch,
    };
  }

  private get url(): string {
    return `${this.cfg.gatewayUrl.replace(/\/+$/, '')}/api/llm/bedrock/converse`;
  }

  async generateBugDraft(req: GenerateBugDraftRequest): Promise<BugDraft> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (this.cfg.gatewayAuthToken) headers['Authorization'] = `Bearer ${this.cfg.gatewayAuthToken}`;

    const res = await this.cfg.fetchImpl(this.url, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        region: this.cfg.region,
        modelId: this.cfg.modelId,
        system: [{ text: req.prompt.systemPrompt }],
        messages: [
          {
            role: 'user',
            content: [{ text: req.prompt.userPrompt }],
          },
        ],
        inferenceConfig: { temperature: 0.1, maxTokens: 2048 },
      }),
    });

    if (!res.ok) throw new Error(`AWS Bedrock HTTP ${res.status}`);
    const data = (await res.json()) as {
      output?: { message?: { content?: Array<{ text?: string }> } };
    };
    const text = data.output?.message?.content?.[0]?.text;
    if (!text) throw new Error('AWS Bedrock boş yanıt döndürdü.');
    return parseAndValidateBugDraftJson(text);
  }

  async summarizeSession(req: SummarizeSessionRequest): Promise<SessionReport> {
    const built = buildSessionSummaryPrompt(req.charterTitle, req.bundles, req.notes);
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (this.cfg.gatewayAuthToken) headers['Authorization'] = `Bearer ${this.cfg.gatewayAuthToken}`;

    const res = await this.cfg.fetchImpl(this.url, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        region: this.cfg.region,
        modelId: this.cfg.modelId,
        system: [{ text: built.systemPrompt }],
        messages: [{ role: 'user', content: [{ text: built.userPrompt }] }],
        inferenceConfig: { temperature: 0.1, maxTokens: 1024 },
      }),
    });

    if (!res.ok) throw new Error(`AWS Bedrock HTTP ${res.status}`);
    const data = (await res.json()) as {
      output?: { message?: { content?: Array<{ text?: string }> } };
    };
    const text = data.output?.message?.content?.[0]?.text ?? '';
    return SessionReportSchema.parse(JSON.parse(text));
  }

  async healthCheck(): Promise<ProviderHealth> {
    const ok = Boolean(this.cfg.gatewayUrl && this.cfg.region && this.cfg.modelId);
    return {
      ok,
      providerId: this.id,
      message: ok ? `AWS Bedrock Converse (${this.cfg.modelId}) hazır.` : 'Bedrock için Gateway URL gerekir.',
    };
  }
}
