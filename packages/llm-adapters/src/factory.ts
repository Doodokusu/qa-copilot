import { AnthropicMessagesProvider } from './providers/anthropic.js';
import { AzureOpenAiProvider } from './providers/azure-openai.js';
import { GeminiApiProvider } from './providers/gemini-api.js';
import { MockLlmProvider } from './providers/mock.js';
import { OpenAiCompatibleProvider } from './providers/openai-compatible.js';
import { DEFAULT_GEMINI_API_MODEL, PROVIDER_PRESETS, type FetchLike, type LlmProvider, type LlmProviderId } from './types.js';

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

function isPlaceholderUrl(url: string): boolean {
  return url.includes('<') || url.includes('>');
}

/**
 * Yerel (loopback) adres mi? Düz http yalnızca burada güvenlidir; aldatıcı alan adları (localhost.evil.test)
 * sayılmaz. IPv6 literalleri bilinçli olarak yoktur: eklenti izin deseni üretemez, gateway de reddeder.
 */
export function isLoopbackHostname(hostname: string): boolean {
  return hostname === 'localhost' || hostname === '127.0.0.1';
}

function resolveEndpoint(providerId: LlmProviderId, custom?: string): string {
  const value = (custom?.trim() || PROVIDER_PRESETS[providerId].defaultEndpoint || '').trim();
  if (!value || isPlaceholderUrl(value)) {
    throw new Error(
      `${PROVIDER_PRESETS[providerId].label} için geçerli bir sunucu adresi girilmelidir; Ayarlar’daki Sunucu adresi alanını doldur.`,
    );
  }
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error('Geçerli bir http/https sunucu adresi girin.');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Sunucu adresi yalnızca http veya https protokolünü kullanabilir.');
  }
  if (parsed.hostname.startsWith('[')) {
    throw new Error('IPv6 adresi desteklenmez; alan adı ya da IPv4 (127.0.0.1) kullanın.');
  }
  // API anahtarı ve kanıt düz metin gitmesin: http yalnızca yerel adreslerde (Ollama vb.)
  if (parsed.protocol === 'http:' && !isLoopbackHostname(parsed.hostname)) {
    throw new Error('Düz http yalnızca yerel (localhost) adreslerde kullanılabilir; uzak sunucu için https kullanın.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('Sunucu adresi kimlik bilgisi (kullanıcı:parola@) içeremez; anahtarı Ayarlar’dan girin.');
  }
  return value;
}

/**
 * Anthropic Messages uç noktasını tamamlar. Neden: kullanıcılar Azure AI Foundry'de kaynak adresini
 * (`https://<kaynak>.services.ai.azure.com`) ya da `/anthropic` köküne kadar olanı yapıştırıyor; adaptör adresi
 * olduğu gibi POST ettiği için sunucu 405 (Method Not Allowed) dönüyordu. Yalnızca bilinen eksik biçimler
 * tamamlanır; özel bir geçit yolu (`/proxy/claude` gibi) ya da zaten `/messages` ile biten adres olduğu gibi
 * kalır. Sorgu dizesi korunur.
 *
 * `/anthropic` ön eki YALNIZCA gerçek Foundry ana bilgisayarına (`*.services.ai.azure.com`) aittir. Kurumsal
 * bir vekilde (ör. LiteLLM) `/anthropic/...` vekilin "geçiş" yoludur: vekilin kendi anahtarını değil istemcinin
 * Anthropic anahtarını bekler ("No anthropic credential is configured on this proxy"). Bu yüzden Foundry dışı
 * adreslerde yalnızca `/v1/messages` tamamlanır, `/anthropic` asla eklenmez.
 */
export function completeAnthropicEndpoint(providerId: 'anthropic' | 'azure-claude', endpoint: string): string {
  const url = new URL(endpoint);
  const path = url.pathname.replace(/\/+$/, '');
  const foundry = providerId === 'azure-claude' && url.hostname.toLowerCase().endsWith('.services.ai.azure.com');
  const full = foundry ? '/anthropic/v1/messages' : '/v1/messages';
  const completions: Record<string, string> = {
    '': full,
    '/v1': '/v1/messages',
    ...(foundry ? { '/anthropic': full, '/anthropic/v1': full } : {}),
  };
  const next = completions[path];
  if (next === undefined) return endpoint;
  url.pathname = next;
  return url.toString();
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
      throw new Error(
        `${preset.label} IAM/ADC kimlik doğrulaması nedeniyle doğrudan tarayıcıda değil, Gateway üzerinden çalıştırılır.`,
      );

    case 'ollama':
      return new OpenAiCompatibleProvider({
        providerId: 'ollama',
        baseUrl: resolveEndpoint('ollama', config.endpoint),
        model: model || 'qwen2.5:14b',
        ...(config.apiKey?.trim() ? { apiKey: config.apiKey.trim() } : {}),
        ...shared,
      });

    case 'openai':
    case 'github-models':
    case 'openai-compatible':
      return new OpenAiCompatibleProvider({
        providerId: config.providerId,
        baseUrl: resolveEndpoint(config.providerId, config.endpoint),
        model: model || preset.defaultModel || 'gpt-4.1-mini',
        apiKey: requireApiKey(config.providerId, config.apiKey),
        ...shared,
      });

    case 'azure-openai':
      return new AzureOpenAiProvider({
        endpoint: resolveEndpoint('azure-openai', config.endpoint),
        deploymentName: requireDeploymentName('azure-openai', model),
        apiKey: requireApiKey('azure-openai', config.apiKey),
        ...shared,
      });

    case 'anthropic':
    case 'azure-claude':
      return new AnthropicMessagesProvider({
        providerId: config.providerId,
        endpoint: completeAnthropicEndpoint(config.providerId, resolveEndpoint(config.providerId, config.endpoint)),
        model:
          config.providerId === 'azure-claude'
            ? requireDeploymentName('azure-claude', model)
            : model || preset.defaultModel || 'claude-sonnet-5-5',
        apiKey: requireApiKey(config.providerId, config.apiKey),
        ...shared,
      });

    case 'gemini-api':
      return new GeminiApiProvider({
        baseUrl: resolveEndpoint('gemini-api', config.endpoint),
        model: model || preset.defaultModel || DEFAULT_GEMINI_API_MODEL,
        apiKey: requireApiKey('gemini-api', config.apiKey),
        ...shared,
      });
  }
}
