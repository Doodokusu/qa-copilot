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
import { isAdaptiveThinkingClaude, rejectsSamplingParams } from '../claude-models.js';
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

export interface AwsBedrockConfig {
  region: string; // ör. eu-central-1
  modelId: string; // ör. global.anthropic.claude-sonnet-5-5 (çıkarım profili) veya amazon.nova-pro-v1:0
  gatewayUrl: string; // Mod 2 BFF proxy (AWS SigV4 imzalama sunucuda yapılır — tarayıcıda IAM secret tutulmaz!)
  gatewayAuthToken?: string;
  fetchImpl?: FetchLike;
  timeoutMs?: number | undefined;
  maxRetries?: number | undefined;
  retryBaseDelayMs?: number | undefined;
}

interface BedrockResponse {
  stopReason?: string | null;
  stop_reason?: string | null;
  output?: { message?: { content?: Array<{ text?: string }> } };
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

  /**
   * Sonnet 5.5 gibi yeni Claude'lar `temperature` değerini reddeder ve düşünme payı ister; Nova ve eski
   * Claude'lar önceki ayarla devam eder.
   */
  private inferenceConfig(maxTokens: number, adaptiveMaxTokens: number): Record<string, number> {
    const modelId = this.cfg.modelId;
    return {
      ...(rejectsSamplingParams(modelId) ? {} : { temperature: 0.1 }),
      maxTokens: isAdaptiveThinkingClaude(modelId) ? adaptiveMaxTokens : maxTokens,
    };
  }

  private resilienceOptions(req: LlmRequestControlOptions) {
    return {
      fetchImpl: this.cfg.fetchImpl,
      signal: req.signal,
      timeoutMs: req.timeoutMs ?? this.cfg.timeoutMs,
      maxRetries: req.maxRetries ?? this.cfg.maxRetries,
      retryBaseDelayMs: req.retryBaseDelayMs ?? this.cfg.retryBaseDelayMs,
    };
  }

  async generateBugDraft(req: GenerateBugDraftRequest): Promise<BugDraft> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (this.cfg.gatewayAuthToken) headers['Authorization'] = `Bearer ${this.cfg.gatewayAuthToken}`;

    const res = await fetchWithResilience(
      this.url,
      {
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
          inferenceConfig: this.inferenceConfig(DRAFT_MAX_OUTPUT_TOKENS, ADAPTIVE_DRAFT_MAX_OUTPUT_TOKENS),
        }),
      },
      this.resilienceOptions(req),
    );

    await throwIfNotOk(res, 'AWS Bedrock', [this.cfg.gatewayAuthToken]);
    const data = (await res.json()) as BedrockResponse;
    assertNotTruncated(data.stopReason ?? data.stop_reason, ['max_tokens'], this.id);
    const text = data.output?.message?.content?.[0]?.text;
    if (!text) throw new Error('AWS Bedrock boş yanıt döndürdü.');
    return parseJsonBugDraft(text);
  }

  async summarizeSession(req: SummarizeSessionRequest): Promise<SessionReport> {
    const built = buildSessionSummaryPrompt(req.charterTitle, req.bundles, req.notes);
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (this.cfg.gatewayAuthToken) headers['Authorization'] = `Bearer ${this.cfg.gatewayAuthToken}`;

    const res = await fetchWithResilience(
      this.url,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({
          region: this.cfg.region,
          modelId: this.cfg.modelId,
          system: [{ text: built.systemPrompt }],
          messages: [{ role: 'user', content: [{ text: built.userPrompt }] }],
          inferenceConfig: this.inferenceConfig(SUMMARY_MAX_OUTPUT_TOKENS, ADAPTIVE_SUMMARY_MAX_OUTPUT_TOKENS),
        }),
      },
      this.resilienceOptions(req),
    );

    await throwIfNotOk(res, 'AWS Bedrock', [this.cfg.gatewayAuthToken]);
    const data = (await res.json()) as BedrockResponse;
    assertNotTruncated(data.stopReason ?? data.stop_reason, ['max_tokens'], this.id);
    const text = data.output?.message?.content?.[0]?.text;
    if (!text) throw new Error('AWS Bedrock boş yanıt döndürdü.');
    return parseJsonSessionReport(text, {
      charterTitle: req.charterTitle,
      bugsCapturedCount: req.bundles.length,
    });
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
