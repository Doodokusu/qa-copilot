import { PROVIDER_PRESETS, type LlmProviderId } from './types.js';

export const DEFAULT_AZURE_OPENAI_API_VERSION = '2024-10-21';

const UNSAFE_URL_CHARS = /[\x00-\x1f\x7f\\]/;

export interface ResolvedLlmEndpoint {
  /** Yerel izin istemi (chrome.permissions) ve adaptör temel yapılandırması için doğrulanmış giriş adresi. */
  baseUrl: string | null;
  /** Adaptörün HTTP isteğinde kullandığı tam etkin adres (bağlantı kimliğinin bir parçası). */
  effectiveUrl: string | null;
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

function formatNormalizedUrl(url: URL): string {
  const cleanPath = url.pathname.replace(/\/+$/, '');
  return `${url.origin}${cleanPath}${url.search}`;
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

/**
 * OpenAI-uyumlu (/chat/completions) uç noktayı URL-güvenli biçimde tamamlar:
 * yol sonuna `/chat/completions` eklenirken sorgu dizesi korunur ve parça (#hash) temizlenir.
 */
export function completeOpenAiEndpoint(endpoint: string): string {
  const url = new URL(endpoint);
  url.hash = '';
  const cleanPath = url.pathname.replace(/\/+$/, '');
  url.pathname = cleanPath.endsWith('/chat/completions') ? cleanPath : `${cleanPath}/chat/completions`;
  return formatNormalizedUrl(url);
}

/**
 * Anthropic Messages uç noktasını adaptörün çağıracağı tam etkin URL'ye normalize eder (yol sonundaki
 * eğik çizgi temizlenir, sorgu parametreleri korunur, parça temizlenir).
 */
export function normalizeAnthropicEffectiveUrl(providerId: 'anthropic' | 'azure-claude', endpoint: string): string {
  const completed = new URL(completeAnthropicEndpoint(providerId, endpoint));
  completed.hash = '';
  return formatNormalizedUrl(completed);
}

/**
 * Azure OpenAI kaynak uç noktasını bağlantı kimliği için tam etkin temel URL'ye normalize eder:
 * yol ön eki + sorgu parametreleri + varsayılan `api-version` korunur; dağıtım adı (model) dışarıda kalır
 * ki dağıtım adı değişimi oturum anahtarını geçersiz kılmasın.
 */
export function normalizeAzureOpenAiEffectiveUrl(
  endpoint: string,
  apiVersion = DEFAULT_AZURE_OPENAI_API_VERSION,
): string {
  const url = new URL(endpoint);
  url.hash = '';
  if (!url.searchParams.has('api-version')) {
    url.searchParams.set('api-version', apiVersion);
  }
  return formatNormalizedUrl(url);
}

/**
 * Sağlayıcı fabrikası, oturum anahtarı eşleştirmesi ve eklenti izin kontrolünün paylaştığı
 * tek adres çözümleyici. Boş adres ile açıkça yazılmış varsayılan adres aynı etkin adresi üretir.
 */
const CREDENTIAL_QUERY_PARAMS = new Set([
  'key', 'apikey', 'api-key', 'api_key', 'access_token', 'accesstoken', 'token', 'sig', 'signature', 'code', 'password', 'secret',
]);

/**
 * Adres kimlik bilgisi taşıyor mu (`kullanıcı:parola@` ya da `?key=…`, `&api-key=…`)? Böyle bir adres tercihlere ve
 * ekip ayarına yazılırsa anahtar diske gider (AGENTS.md §3). `api-version` gibi sıradan parametreler etkilenmez.
 */
export function endpointCarriesCredential(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return /[?&](?:api[-_]?key|key|access_?token|token|sig|signature)=/i.test(trimmed);
  }
  if (parsed.username || parsed.password) return true;
  for (const name of parsed.searchParams.keys()) {
    if (CREDENTIAL_QUERY_PARAMS.has(name.toLowerCase())) return true;
  }
  return false;
}

export function resolveLlmEndpoint(providerId: LlmProviderId, customEndpoint?: string): ResolvedLlmEndpoint {
  const preset = PROVIDER_PRESETS[providerId];
  if (providerId === 'mock' || providerId === 'byo-chat') {
    return { baseUrl: null, effectiveUrl: null };
  }
  if (providerId === 'vertex-ai' || providerId === 'aws-bedrock') {
    throw new Error(
      `${preset.label} kurum hesabıyla kimlik doğrulaması gerektirdiği için tarayıcıdan değil, ara sunucu üzerinden çalışır.`,
    );
  }

  const value = (customEndpoint?.trim() || preset.defaultEndpoint || '').trim();
  if (!value || isPlaceholderUrl(value)) {
    throw new Error(
      `${preset.label} için geçerli bir sunucu adresi girilmelidir; Ayarlar’daki Sunucu adresi alanını doldur.`,
    );
  }
  if (UNSAFE_URL_CHARS.test(value)) {
    throw new Error('Geçerli bir http/https sunucu adresi girin.');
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
  if (endpointCarriesCredential(value)) {
    throw new Error('Sunucu adresi API anahtarı (?key=…) içeremez; adresten çıkar ve anahtarı Ayarlar’dan gir.');
  }

  parsed.hash = '';
  const baseUrl = value.includes('#') ? formatNormalizedUrl(parsed) : value;

  switch (providerId) {
    case 'anthropic':
    case 'azure-claude':
      return { baseUrl, effectiveUrl: normalizeAnthropicEffectiveUrl(providerId, parsed.toString()) };
    case 'openai':
    case 'github-models':
    case 'ollama':
    case 'openai-compatible':
      return { baseUrl, effectiveUrl: completeOpenAiEndpoint(parsed.toString()) };
    case 'azure-openai':
      return { baseUrl, effectiveUrl: normalizeAzureOpenAiEffectiveUrl(parsed.toString()) };
    case 'gemini-api':
      return { baseUrl, effectiveUrl: formatNormalizedUrl(parsed) };
  }
}

export function tryResolveLlmEndpoint(providerId: LlmProviderId, customEndpoint?: string): ResolvedLlmEndpoint | null {
  try {
    return resolveLlmEndpoint(providerId, customEndpoint);
  } catch {
    return null;
  }
}
