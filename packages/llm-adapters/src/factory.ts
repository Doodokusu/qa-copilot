import { resolveLlmEndpoint } from './llm-url.js';
import { AnthropicMessagesProvider } from './providers/anthropic.js';
import { AzureOpenAiProvider } from './providers/azure-openai.js';
import { GeminiApiProvider } from './providers/gemini-api.js';
import { MockLlmProvider } from './providers/mock.js';
import { OpenAiCompatibleProvider } from './providers/openai-compatible.js';
import { DEFAULT_GEMINI_API_MODEL, PROVIDER_PRESETS, type FetchLike, type LlmProvider, type LlmProviderId } from './types.js';

export { completeAnthropicEndpoint, isLoopbackHostname } from './llm-url.js';

export interface CreateLlmProviderConfig {
  providerId: LlmProviderId;
  endpoint?: string | undefined;
  model?: string | undefined;
  apiKey?: string | undefined;
  fetchImpl?: FetchLike | undefined;
  timeoutMs?: number | undefined;
  maxRetries?: number | undefined;
  retryBaseDelayMs?: number | undefined;
}

/** Dağıtım adı: boşsa yalnızca profilde güvenilir bir varsayılan (Foundry Claude) varsa ona düşülür. */
function requireDeploymentName(providerId: LlmProviderId, model: string): string {
  if (!model && PROVIDER_PRESETS[providerId].defaultModel) return PROVIDER_PRESETS[providerId].defaultModel!;
  if (!model) {
    throw new Error(
      `${PROVIDER_PRESETS[providerId].label} için dağıtım adı girilmelidir; Ayarlar’daki Dağıtım adı alanını doldur.`,
    );
  }
  return model;
}

function requireApiKey(providerId: LlmProviderId, apiKey?: string): string {
  const cleaned = apiKey?.trim() ?? '';
  if (!cleaned) {
    throw new Error(
      `${PROVIDER_PRESETS[providerId].label} için oturum API anahtarı tanımlı değil. Ayarlar'dan girin.`,
    );
  }
  return cleaned;
}

/**
 * Seçili sağlayıcı profiline göre ilgili LlmProvider örneğini tek merkezden kurar.
 * Hem Web köprüsü hem Chrome/Edge Service Worker bu fabrikayı paylaşır.
 */
export function createLlmProvider(config: CreateLlmProviderConfig): LlmProvider {
  const preset = PROVIDER_PRESETS[config.providerId];
  const model = (config.model?.trim() || preset.defaultModel || '').trim();
  const shared = {
    ...(config.fetchImpl ? { fetchImpl: config.fetchImpl } : {}),
    ...(config.timeoutMs !== undefined ? { timeoutMs: config.timeoutMs } : {}),
    ...(config.maxRetries !== undefined ? { maxRetries: config.maxRetries } : {}),
    ...(config.retryBaseDelayMs !== undefined ? { retryBaseDelayMs: config.retryBaseDelayMs } : {}),
  };

  switch (config.providerId) {
    case 'mock':
    case 'byo-chat':
      return new MockLlmProvider();

    case 'vertex-ai':
    case 'aws-bedrock':
      resolveLlmEndpoint(config.providerId, config.endpoint);
      throw new Error(
        `${preset.label} kurum hesabıyla kimlik doğrulaması gerektirdiği için tarayıcıdan değil, ara sunucu üzerinden çalışır.`,
      );

    case 'ollama':
      return new OpenAiCompatibleProvider({
        providerId: 'ollama',
        baseUrl: resolveLlmEndpoint('ollama', config.endpoint).effectiveUrl!,
        model: model || 'qwen2.5:14b',
        ...(config.apiKey?.trim() ? { apiKey: config.apiKey.trim() } : {}),
        ...shared,
      });

    case 'openai':
    case 'github-models':
    case 'openai-compatible':
      return new OpenAiCompatibleProvider({
        providerId: config.providerId,
        baseUrl: resolveLlmEndpoint(config.providerId, config.endpoint).effectiveUrl!,
        model: model || preset.defaultModel || 'gpt-4.1-mini',
        apiKey: requireApiKey(config.providerId, config.apiKey),
        ...shared,
      });

    case 'azure-openai':
      return new AzureOpenAiProvider({
        endpoint: resolveLlmEndpoint('azure-openai', config.endpoint).effectiveUrl!,
        deploymentName: requireDeploymentName('azure-openai', model),
        apiKey: requireApiKey('azure-openai', config.apiKey),
        ...shared,
      });

    case 'anthropic':
    case 'azure-claude':
      return new AnthropicMessagesProvider({
        providerId: config.providerId,
        endpoint: resolveLlmEndpoint(config.providerId, config.endpoint).effectiveUrl!,
        model:
          config.providerId === 'azure-claude'
            ? requireDeploymentName('azure-claude', model)
            : model || preset.defaultModel || 'claude-sonnet-5-5',
        apiKey: requireApiKey(config.providerId, config.apiKey),
        ...shared,
      });

    case 'gemini-api':
      return new GeminiApiProvider({
        baseUrl: resolveLlmEndpoint('gemini-api', config.endpoint).effectiveUrl!,
        model: model || preset.defaultModel || DEFAULT_GEMINI_API_MODEL,
        apiKey: requireApiKey('gemini-api', config.apiKey),
        ...shared,
      });
  }
}
