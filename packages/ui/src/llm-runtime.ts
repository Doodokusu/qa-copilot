import {
  PROVIDER_PRESETS,
  ResilientLlmClient,
  createLlmProvider,
  describeLlmFailure,
  isLoopbackHostname,
  resolveLlmTimeoutMs,
  testLlmConnection,
  type LlmProviderId,
} from '@qa-copilot/llm-adapters';
import type {
  LlmGenerateDraftRequest,
  LlmGenerateDraftResponse,
  LlmSummarizeSessionRequest,
  LlmSummarizeSessionResponse,
  LlmTestConnectionRequest,
  LlmTestConnectionResponse,
} from './host-bridge.js';

/**
 * React/DOM bağımsız (izomorfik) canlı LLM yürütücüsü.
 * Web köprüsü ve Chrome/Edge Service Worker bu ortak giriş noktasını kullanarak
 * yerel maskeleme + şema doğrulama + Mock yedekleme zincirini tek yerden çalıştırır.
 */
export {
  LlmGenerateDraftRequestSchema,
  LlmRequestIdSchema,
  LlmSummarizeSessionRequestSchema,
  LlmTestConnectionRequestSchema,
  type LlmGenerateDraftRequestInput,
  type LlmSummarizeSessionRequestInput,
  type RedactionOptionsInput,
} from '@qa-copilot/llm-adapters';

export async function runLlmDraftGeneration(
  req: LlmGenerateDraftRequest,
  apiKey: string | null,
): Promise<LlmGenerateDraftResponse> {
  const provider = createLlmProvider({
    providerId: req.provider,
    endpoint: req.endpoint,
    model: req.model,
    apiKey: apiKey ?? undefined,
  });
  const client = new ResilientLlmClient(provider, {
    timeoutMs: resolveLlmTimeoutMs(req.provider, req.endpoint, req.timeoutMs),
    maxRetries: 1,
  });
  const res = await client.generateFromRawBundle(req.bundle, {
    tone: req.tone,
    // Varsayılan: ekran görüntüsü gönderilmez (yalnızca açık izinle)
    includeScreenshots: req.includeScreenshots === true,
    ...(typeof req.primaryNetworkErrorId === 'string' ? { primaryNetworkErrorId: req.primaryNetworkErrorId } : {}),
    ...(req.redactionOptions ? { redactionOptions: req.redactionOptions } : {}),
    ...(req.signal ? { signal: req.signal } : {}),
  });
  return {
    draft: res.draft,
    providerId: res.providerId,
    usedFallback: res.usedFallback,
    ...(res.fallbackReason ? { fallbackReason: res.fallbackReason } : {}),
    ...(res.fallbackKind ? { fallbackKind: res.fallbackKind } : {}),
    ...(res.fallbackMessage ? { fallbackMessage: res.fallbackMessage } : {}),
    latencyMs: res.latencyMs,
  };
}

export async function runLlmSessionSummary(
  req: LlmSummarizeSessionRequest,
  apiKey: string | null,
): Promise<LlmSummarizeSessionResponse> {
  const provider = createLlmProvider({
    providerId: req.provider,
    endpoint: req.endpoint,
    model: req.model,
    apiKey: apiKey ?? undefined,
  });
  const client = new ResilientLlmClient(provider, {
    timeoutMs: resolveLlmTimeoutMs(req.provider, req.endpoint, req.timeoutMs),
    maxRetries: 1,
  });
  const res = await client.summarizeSessionFromRaw(
    req.charterTitle,
    req.bundles,
    req.notes ?? [],
    {
      ...(req.redactionOptions ? { redactionOptions: req.redactionOptions } : {}),
      ...(req.signal ? { signal: req.signal } : {}),
    },
  );
  return {
    report: res.report,
    providerId: res.providerId,
    usedFallback: res.usedFallback,
    ...(res.fallbackReason ? { fallbackReason: res.fallbackReason } : {}),
    ...(res.fallbackKind ? { fallbackKind: res.fallbackKind } : {}),
    ...(res.fallbackMessage ? { fallbackMessage: res.fallbackMessage } : {}),
    latencyMs: res.latencyMs,
  };
}

/**
 * Bağlantı testi. Sağlayıcı kurulamıyorsa (ör. anahtar/adres eksik) ağa hiç çıkmadan 'config' hatası döner;
 * `createLlmProvider` mesajı yalnızca yapılandırma bilgisi içerir (sır içermez).
 */
export async function runLlmConnectionTest(
  req: LlmTestConnectionRequest,
  apiKey: string | null,
): Promise<LlmTestConnectionResponse> {
  let provider;
  try {
    provider = createLlmProvider({
      providerId: req.provider,
      endpoint: req.endpoint,
      model: req.model,
      apiKey: apiKey ?? undefined,
    });
  } catch (err) {
    return {
      ok: false,
      kind: 'config',
      message: err instanceof Error && err.message ? err.message : describeLlmFailure('config'),
      latencyMs: 0,
    };
  }
  return testLlmConnection(provider, { timeoutMs: resolveLlmTimeoutMs(req.provider, req.endpoint, req.timeoutMs) });
}

/** Eklenti host izni istemek için hedef sağlayıcının çözümlenmiş URL'ini döner (çevrimdışıysa null). */
export function resolveLlmEndpointForPermission(
  providerId: LlmProviderId,
  customEndpoint?: string,
): string | null {
  if (providerId === 'mock' || providerId === 'byo-chat') return null;
  const raw = (customEndpoint?.trim() || PROVIDER_PRESETS[providerId].defaultEndpoint || '').trim();
  if (!raw || raw.includes('<') || raw.includes('>')) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.username || parsed.password) return null;
    if (parsed.hostname.startsWith('[')) return null; // IPv6 literali: izin deseni üretilemez
    if (parsed.protocol === 'https:') return raw;
    // Düz http yalnızca loopback: uzak sunucu için izin penceresi hiç açılmaz
    return parsed.protocol === 'http:' && isLoopbackHostname(parsed.hostname) ? raw : null;
  } catch {
    return null;
  }
}
