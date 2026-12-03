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

export interface GeminiApiConfig {
  model?: string; // ör. gemini-2.5-flash
  apiKey: string;
  baseUrl?: string;
  fetchImpl?: FetchLike;
}

/**
 * Kişisel / Genel Kullanım Google AI Studio (Gemini API) Adaptörü.
 * Kurumsal Vertex AI'dan farklı olarak doğrudan AI Studio API anahtarı ile çalışır.
 */
export class GeminiApiProvider implements LlmProvider {
  readonly id = 'gemini-api' as const;
  private readonly cfg: Required<Omit<GeminiApiConfig, 'fetchImpl'>> & { fetchImpl: FetchLike };

  constructor(config: GeminiApiConfig) {
    this.cfg = {
      model: config.model ?? 'gemini-2.5-flash',
      apiKey: config.apiKey,
      baseUrl: (config.baseUrl ?? 'https://generativelanguage.googleapis.com/v1beta').replace(/\/+$/, ''),
      fetchImpl: config.fetchImpl ?? fetch,
    };
  }

  private get url(): string {
    return `${this.cfg.baseUrl}/models/${encodeURIComponent(this.cfg.model)}:generateContent`;
  }

  async generateBugDraft(req: GenerateBugDraftRequest): Promise<BugDraft> {
    const parts: Array<Record<string, unknown>> = [{ text: req.prompt.userPrompt }];
    for (const dataUrl of req.prompt.screenshotDataUrls) {
      const parsed = extractBase64FromDataUrl(dataUrl);
      if (parsed) parts.push({ inlineData: { mimeType: parsed.mimeType, data: parsed.data } });
    }

    const res = await this.cfg.fetchImpl(this.url, {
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
    });

    if (!res.ok) throw new Error(`Gemini API HTTP ${res.status}`);
    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) throw new Error('Gemini API boş yanıt döndürdü.');
    return parseAndValidateBugDraftJson(text);
  }

  async summarizeSession(req: SummarizeSessionRequest): Promise<SessionReport> {
    const built = buildSessionSummaryPrompt(req.charterTitle, req.bundles, req.notes);
    const res = await this.cfg.fetchImpl(this.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': this.cfg.apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: built.systemPrompt }] },
        contents: [{ role: 'user', parts: [{ text: built.userPrompt }] }],
        generationConfig: { temperature: 0.1, responseMimeType: 'application/json' },
      }),
    });
    if (!res.ok) throw new Error(`Gemini API HTTP ${res.status}`);
    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
    return SessionReportSchema.parse(JSON.parse(text));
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
