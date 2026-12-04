import { isLoopbackHostname } from './factory.js';
import { DEFAULT_LLM_TIMEOUT_MS } from './http-utils.js';
import type { LlmProviderId } from './types.js';

/**
 * LLM istek süresi (zaman aşımı) kararı — tek kaynak.
 *
 * Neden: süre 30 sn'ye sabitti; yerel modeller (Ollama/LM Studio) ilk istekte modeli belleğe yüklerken
 * 30 sn'yi aşabiliyor ve kullanıcı her seferinde (artık nedeniyle birlikte) Mock'a düşüyordu. Yerel sunucuda
 * varsayılan 120 sn, bulutta 30 sn; kullanıcı Ayarlar'dan değiştirebilir. Her değer güvenli aralığa
 * kıstırılır: anlamsız kısa süre ya da fiilen sonsuz bekleme olmaz.
 */
// Bulut varsayılanı (30 sn) `http-utils.ts`teki tek tanımdır; burada yeniden tanımlanmaz.
export const LOCAL_LLM_TIMEOUT_MS = 120_000;
export const MIN_LLM_TIMEOUT_MS = 5_000;
export const MAX_LLM_TIMEOUT_MS = 600_000;

function isLocalTarget(providerId: LlmProviderId, endpoint?: string): boolean {
  if (providerId === 'ollama') return true;
  if (!endpoint) return false;
  try {
    return isLoopbackHostname(new URL(endpoint.trim()).hostname);
  } catch {
    return false;
  }
}

/** `requestedMs` geçerli (sonlu, > 0) değilse "otomatik": sağlayıcıya göre varsayılan. */
export function resolveLlmTimeoutMs(
  providerId: LlmProviderId,
  endpoint?: string,
  requestedMs?: number,
): number {
  if (typeof requestedMs === 'number' && Number.isFinite(requestedMs) && requestedMs > 0) {
    return Math.min(MAX_LLM_TIMEOUT_MS, Math.max(MIN_LLM_TIMEOUT_MS, Math.round(requestedMs)));
  }
  return isLocalTarget(providerId, endpoint) ? LOCAL_LLM_TIMEOUT_MS : DEFAULT_LLM_TIMEOUT_MS;
}
