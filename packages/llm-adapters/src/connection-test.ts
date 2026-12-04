import { z } from 'zod';
import { MAX_LLM_TIMEOUT_MS } from './timeouts.js';
import { explainLlmError, type LlmFailureKind } from './errors.js';
import { PROVIDER_PRESETS, type LlmProvider, type LlmProviderId, type LlmRequestControlOptions } from './types.js';

/** Bağlantı testi isteği: eklenti mesaj sınırında (message-guard) Zod ile doğrulanır. */
export const LlmTestConnectionRequestSchema = z
  .object({
    provider: z.enum(Object.keys(PROVIDER_PRESETS) as [LlmProviderId, ...LlmProviderId[]]),
    endpoint: z.string().max(2048).optional(),
    model: z.string().max(200).optional(),
    timeoutMs: z.number().int().min(1).max(MAX_LLM_TIMEOUT_MS).optional(),
  })
  .strict();

export interface ConnectionTestResult {
  ok: boolean;
  kind?: LlmFailureKind;
  message: string;
  latencyMs: number;
}

const PING_TIMEOUT_MS = 15_000;

/**
 * Sağlayıcıya GERÇEK, küçük bir istek atar (anahtar + model + adres birlikte doğrulanır).
 * Kanıt/PII göndermez, yeniden denemez; hata Türkçe nedene çevrilir. Ping'i olmayan yerel sağlayıcı
 * (Mock) ağ çağrısı olmadan `healthCheck` sonucunu döner.
 */
export async function testLlmConnection(
  provider: LlmProvider,
  opts: LlmRequestControlOptions = {},
): Promise<ConnectionTestResult> {
  const started = Date.now();
  if (!provider.ping) {
    const health = await provider.healthCheck();
    return { ok: health.ok, message: health.message, latencyMs: Date.now() - started };
  }
  try {
    await provider.ping({ timeoutMs: PING_TIMEOUT_MS, maxRetries: 0, ...opts });
    const latencyMs = Date.now() - started;
    return { ok: true, message: `Bağlantı başarılı (${latencyMs} ms).`, latencyMs };
  } catch (err) {
    const info = explainLlmError(err);
    return { ok: false, kind: info.kind, message: info.message, latencyMs: Date.now() - started };
  }
}
