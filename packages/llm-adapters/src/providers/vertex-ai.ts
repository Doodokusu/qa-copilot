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

export interface VertexAiConfig {
  projectId: string;
  location: string; // ör. europe-west1
  model: string; // ör. gemini-2.5-flash
  accessToken?: string; // Gateway (ADC/Workload Identity) tarafından sağlanır
  gatewayUrl?: string; // Mod 2 BFF proxy adresi (varsa doğrudan bunu çağırır)
  fetchImpl?: FetchLike;
}

/**
 * Kurumsal Google Cloud Vertex AI (Gemini) Adaptörü.
 * Native responseMimeType: 'application/json' + multimodal Vision destekler.
 */
export class VertexAiProvider implements LlmProvider {
  readonly id = 'vertex-ai' as const;
  private readonly cfg: VertexAiConfig & { fetchImpl: FetchLike };

  constructor(config: VertexAiConfig) {
    this.cfg = {
      ...config,
      fetchImpl: config.fetchImpl ?? fetch,
    };
  }

  private get url(): string {
    if (this.cfg.gatewayUrl) {
      return `${this.cfg.gatewayUrl.replace(/\/+$/, '')}/api/llm/vertex/generate`;
    }
    return `https://${this.cfg.location}-aiplatform.googleapis.com/v1/projects/${encodeURIComponent(this.cfg.projectId)}/locations/${encodeURIComponent(this.cfg.location)}/publishers/google/models/${encodeURIComponent(this.cfg.model)}:generateContent`;
  }

  async generateBugDraft(req: GenerateBugDraftRequest): Promise<BugDraft> {
    const parts: Array<Record<string, unknown>> = [{ text: req.prompt.userPrompt }];
    for (const dataUrl of req.prompt.screenshotDataUrls) {
      const parsed = extractBase64FromDataUrl(dataUrl);
      if (parsed) {
        parts.push({ inlineData: { mimeType: parsed.mimeType, data: parsed.data } });
      }
    }

    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (this.cfg.accessToken) headers['Authorization'] = `Bearer ${this.cfg.accessToken}`;

    const res = await this.cfg.fetchImpl(this.url, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: req.prompt.systemPrompt }] },
        contents: [{ role: 'user', parts }],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: 'application/json',
        },
      }),
    });

    if (!res.ok) throw new Error(`Vertex AI HTTP ${res.status}`);
    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) throw new Error('Vertex AI boş yanıt döndürdü.');
    return parseAndValidateBugDraftJson(text);
  }

  async summarizeSession(req: SummarizeSessionRequest): Promise<SessionReport> {
    const built = buildSessionSummaryPrompt(req.charterTitle, req.bundles, req.notes);
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (this.cfg.accessToken) headers['Authorization'] = `Bearer ${this.cfg.accessToken}`;

    const res = await this.cfg.fetchImpl(this.url, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: built.systemPrompt }] },
        contents: [{ role: 'user', parts: [{ text: built.userPrompt }] }],
        generationConfig: { temperature: 0.1, responseMimeType: 'application/json' },
      }),
    });
    if (!res.ok) throw new Error(`Vertex AI HTTP ${res.status}`);
    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
    return SessionReportSchema.parse(JSON.parse(text));
  }

  async healthCheck(): Promise<ProviderHealth> {
    const ok = Boolean(this.cfg.gatewayUrl || (this.cfg.projectId && this.cfg.location && this.cfg.accessToken));
    return {
      ok,
      providerId: this.id,
      message: ok ? `Vertex AI (${this.cfg.model}) hazır.` : 'Vertex AI için Gateway veya IAM erişim tokenı gerekir.',
    };
  }
}
