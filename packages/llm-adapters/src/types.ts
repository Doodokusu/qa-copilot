import type { EvidenceBundle } from '@qa-copilot/core';
import type { BugDraft, DraftTone } from '@qa-copilot/jira-kit';
import type { RedactionReport } from '@qa-copilot/redaction';
import type { LlmFailureKind } from './errors.js';
import type { BuiltPrompt, SessionReport } from '@qa-copilot/prompts';

export type { SessionReport };

export type LlmProviderId =
  | 'mock'
  | 'byo-chat'
  | 'azure-openai'
  | 'azure-claude'
  | 'vertex-ai'
  | 'aws-bedrock'
  | 'github-models'
  | 'anthropic'
  | 'openai'
  | 'gemini-api'
  | 'ollama'
  | 'openai-compatible';

/**
 * Google AI Studio (Gemini API) varsayılan modeli. Canlı doğrulamada `gemini-2.5-flash` yeni anahtarlara
 * "artık yeni kullanıcılara açık değil" (404) döndü; Google'ın önerdiği hızlı model seçildi. Model adları
 * sağlayıcı tarafında emekli edilebilir: Ayarlar'daki "Model" alanı her zaman önceliklidir. Vertex AI
 * ayrı bir katalogdur ve bu sabiti kullanmaz.
 */
export const DEFAULT_GEMINI_API_MODEL = 'gemini-3.5-flash-lite';

export interface ProviderPreset {
  id: LlmProviderId;
  label: string;
  group: 'offline' | 'corporate' | 'personal-local';
  defaultEndpoint?: string;
  defaultModel?: string;
  /**
   * Model alanı kurumun kendi verdiği dağıtım adıdır (Azure). `defaultModel` yoksa (Azure OpenAI: ad tamamen
   * kuruma özel) önceden doldurulmaz ve boşsa tahmine düşülmez. Varsa (Foundry Claude: dağıtım adı varsayılan
   * olarak model adıdır) güncel model adı önerilir; testçi farklı ad verdiyse değiştirir.
   */
  modelIsDeploymentName?: boolean;
  requiresApiKey: boolean;
  supportsDirectBrowserCall: boolean;
  hint: string;
}

/**
 * Kullanıcıların URL/protokol ezberlemeden seçebileceği hazır sağlayıcı profilleri.
 * Gizli anahtarlar (API key / PAT) asla bu profillerde veya team-config.json'da saklanmaz.
 */
export const PROVIDER_PRESETS: Record<LlmProviderId, ProviderPreset> = {
  mock: {
    id: 'mock',
    label: 'Yerel Taslak (Mock / Çevrimdışı)',
    group: 'offline',
    requiresApiKey: false,
    supportsDirectBrowserCall: true,
    hint: 'Ağ çağrısı olmadan kanıtlardan deterministik taslak üretir.',
  },
  'byo-chat': {
    id: 'byo-chat',
    label: 'Kendi AI Sohbetim (ChatGPT / Claude / Copilot)',
    group: 'offline',
    requiresApiKey: false,
    supportsDirectBrowserCall: true,
    hint: 'API anahtarı gerekmez: maskelenmiş promptu kopyalayıp kendi AI üyeliğine yapıştırırsın.',
  },
  'azure-openai': {
    id: 'azure-openai',
    label: 'Azure OpenAI (Kurumsal)',
    group: 'corporate',
    defaultEndpoint: 'https://<kaynak>.openai.azure.com',
    modelIsDeploymentName: true,
    requiresApiKey: true,
    supportsDirectBrowserCall: true,
    hint: 'Kurumunun Azure OpenAI kaynağındaki adres ve anahtarla çalışır.',
  },
  'azure-claude': {
    id: 'azure-claude',
    label: 'Azure Claude (Azure AI Foundry)',
    group: 'corporate',
    defaultEndpoint: 'https://<kaynak>.services.ai.azure.com/anthropic/v1/messages',
    // Foundry'de dağıtım adı varsayılan olarak model adıdır; güncel Sonnet (eski 4.5 dağıtımı çoğu kaynakta yok)
    defaultModel: 'claude-sonnet-5-5',
    modelIsDeploymentName: true,
    requiresApiKey: true,
    supportsDirectBrowserCall: true,
    hint: 'Kurumunun Azure AI Foundry kaynağındaki Claude adresi ve anahtarıyla çalışır.',
  },
  'vertex-ai': {
    id: 'vertex-ai',
    label: 'Google Cloud Vertex AI (Kurumsal)',
    group: 'corporate',
    defaultModel: 'gemini-2.5-flash',
    requiresApiKey: false,
    supportsDirectBrowserCall: false,
    hint: 'Kurumsal IAM / ADC kimlik doğrulaması için Gateway üzerinden çalışır.',
  },
  'aws-bedrock': {
    id: 'aws-bedrock',
    label: 'AWS Bedrock — Converse API (Kurumsal)',
    group: 'corporate',
    // Sonnet 5.5 Bedrock'ta yalnızca çıkarım profiliyle çağrılır (taban kimlik isteğe açık değil)
    defaultModel: 'global.anthropic.claude-sonnet-5-5',
    requiresApiKey: false,
    supportsDirectBrowserCall: false,
    hint: 'AWS IAM / SigV4 imzalaması için Gateway üzerinden çalışır.',
  },
  'github-models': {
    id: 'github-models',
    label: 'GitHub Models (GitHub PAT / Copilot Ekosistemi)',
    group: 'personal-local',
    defaultEndpoint: 'https://models.github.ai/inference',
    defaultModel: 'openai/gpt-4.1-mini',
    requiresApiKey: true,
    supportsDirectBrowserCall: true,
    hint: 'Kendi GitHub Personal Access Token (models:read) ile GPT, Claude veya Llama çalıştır.',
  },
  anthropic: {
    id: 'anthropic',
    label: 'Anthropic Claude API',
    group: 'personal-local',
    defaultEndpoint: 'https://api.anthropic.com/v1/messages',
    defaultModel: 'claude-sonnet-5-5',
    requiresApiKey: true,
    supportsDirectBrowserCall: false,
    hint: 'Kişisel veya ekip Anthropic API anahtarı (Gateway veya Extension üzerinden).',
  },
  openai: {
    id: 'openai',
    label: 'OpenAI API',
    group: 'personal-local',
    defaultEndpoint: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4.1-mini',
    requiresApiKey: true,
    supportsDirectBrowserCall: true,
    hint: 'Standart OpenAI API anahtarı ile.',
  },
  'gemini-api': {
    id: 'gemini-api',
    label: 'Google Gemini API (AI Studio)',
    group: 'personal-local',
    defaultEndpoint: 'https://generativelanguage.googleapis.com/v1beta',
    defaultModel: DEFAULT_GEMINI_API_MODEL,
    requiresApiKey: true,
    supportsDirectBrowserCall: true,
    hint: 'Kişisel Google AI Studio API anahtarı ile.',
  },
  ollama: {
    id: 'ollama',
    label: 'Ollama / LM Studio (Yerel %100 Offline)',
    group: 'personal-local',
    defaultEndpoint: 'http://localhost:11434/v1',
    defaultModel: 'qwen2.5:14b',
    requiresApiKey: false,
    supportsDirectBrowserCall: true,
    hint: 'Kendi bilgisayarında çalışan açık kaynak LLM — sıfır maliyet, sıfır veri çıkışı.',
  },
  'openai-compatible': {
    id: 'openai-compatible',
    label: 'Özel OpenAI-Uyumlu Endpoint (OpenRouter / vLLM / LiteLLM)',
    group: 'personal-local',
    defaultEndpoint: 'https://openrouter.ai/api/v1',
    defaultModel: 'anthropic/claude-sonnet-5.5',
    requiresApiKey: true,
    supportsDirectBrowserCall: true,
    hint: 'OpenAI /v1/chat/completions standardını destekleyen herhangi bir servis.',
  },
};

export interface LlmRequestControlOptions {
  signal?: AbortSignal | undefined;
  timeoutMs?: number | undefined;
  maxRetries?: number | undefined;
  retryBaseDelayMs?: number | undefined;
}

export interface GenerateBugDraftRequest extends LlmRequestControlOptions {
  sanitizedBundle: EvidenceBundle;
  redactionReport: RedactionReport;
  prompt: BuiltPrompt;
  tone?: DraftTone;
}

export interface BugDraftGenerationResult {
  draft: BugDraft;
  providerId: LlmProviderId;
  promptVersion: string;
  usedFallback: boolean;
  fallbackReason?: string;
  /** Yedeğe düşme nedeninin sınıfı (UI'da nedene göre yönlendirme). */
  fallbackKind?: LlmFailureKind;
  /** Kullanıcıya gösterilebilir, Türkçe ve sır içermeyen kısa neden. */
  fallbackMessage?: string;
  latencyMs: number;
  estimatedTokens: number;
}

/**
 * Oturum özeti isteği. `sanitized: true` işareti, bundle/not/başlık içeriğinin
 * ResilientLlmClient.summarizeSessionFromRaw içinde yerelde maskelendiğini belgeler;
 * sağlayıcılar ham veriyle doğrudan çağrılmamalıdır.
 */
export interface SummarizeSessionRequest extends LlmRequestControlOptions {
  readonly sanitized: true;
  charterTitle: string;
  bundles: EvidenceBundle[];
  notes: string[];
}

export interface SessionSummaryResult {
  report: SessionReport;
  providerId: LlmProviderId;
  usedFallback: boolean;
  fallbackReason?: string;
  /** Yedeğe düşme nedeninin sınıfı (UI'da nedene göre yönlendirme). */
  fallbackKind?: LlmFailureKind;
  /** Kullanıcıya gösterilebilir, Türkçe ve sır içermeyen kısa neden. */
  fallbackMessage?: string;
  latencyMs: number;
}

export interface ProviderHealth {
  ok: boolean;
  providerId: LlmProviderId;
  message: string;
}

export interface ConnectionTestResult {
  ok: boolean;
  kind?: LlmFailureKind;
  code?: 'LLM_KEY_REQUIRED' | (string & {});
  message: string;
  latencyMs: number;
}

export interface LlmProvider {
  readonly id: LlmProviderId;
  generateBugDraft(req: GenerateBugDraftRequest): Promise<BugDraft>;
  summarizeSession(req: SummarizeSessionRequest): Promise<SessionReport>;
  healthCheck(): Promise<ProviderHealth>;
  /** Gerçek ağ isteğiyle bağlantı testi (kanıt göndermez). Yoksa `healthCheck` kullanılır. */
  ping?(opts?: LlmRequestControlOptions): Promise<void>;
}

export type FetchLike = typeof fetch;
