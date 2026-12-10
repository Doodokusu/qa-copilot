import { z } from 'zod';

/**
 * Sağlayıcının bildirdiği token kullanımı (v0.4 T1). Yerel metin tahmini (`estimatedTokens`) ayrı alandır;
 * sağlayıcı sayı göndermediyse alanlar boş kalır ve durum `unreported` olur, tahminle doldurulmaz.
 *
 * `inputTokens` faturalanan girişin tamamıdır (önbellekten okunan ve önbelleğe yazılan dahil);
 * `cacheReadTokens` / `cacheWriteTokens` bunun parçasıdır. Sağlayıcılar bunu farklı sayar:
 * OpenAI ve Gemini önbelleği girişe katar, Claude ayrı alanlarda verir; çeviri `readProviderUsage` içindedir.
 */
const tokenCount = z.number().int().nonnegative();

export const LlmUsageSchema = z
  .object({
    status: z.enum(['measured', 'unreported']),
    inputTokens: tokenCount.optional(),
    outputTokens: tokenCount.optional(),
    cacheReadTokens: tokenCount.optional(),
    cacheWriteTokens: tokenCount.optional(),
    reasoningTokens: tokenCount.optional(),
    /** Gönderilen HTTP isteği sayısı (429/5xx yeniden denemeleri dahil). */
    attempts: z.number().int().positive(),
    finishReason: z.string().max(40).optional(),
  })
  .strict();
export type LlmUsage = z.infer<typeof LlmUsageSchema>;

/** Tek bir sağlayıcı yanıtından okunan sayaçlar. */
export interface ProviderUsageCounters {
  inputTokens?: number;
  outputTokens?: number;
  cacheReadTokens?: number;
  cacheWriteTokens?: number;
  reasoningTokens?: number;
  finishReason?: string;
}

export type ProviderUsageShape = 'openai' | 'anthropic' | 'gemini';

function obj(v: unknown): Record<string, unknown> | undefined {
  return v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined;
}

function count(v: unknown): number | undefined {
  return typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : undefined;
}

type MaybeCounters = { [K in keyof ProviderUsageCounters]: ProviderUsageCounters[K] | undefined };

function compact(c: MaybeCounters): ProviderUsageCounters {
  const out: ProviderUsageCounters = {};
  for (const [k, v] of Object.entries(c) as Array<[keyof ProviderUsageCounters, number | string | undefined]>) {
    if (v !== undefined) (out as Record<string, unknown>)[k] = v;
  }
  return out;
}

/** Sağlayıcı yanıt gövdesinden kullanım sayaçlarını okur; geçersiz ya da eksik alan boş kalır. */
export function readProviderUsage(shape: ProviderUsageShape, body: unknown): ProviderUsageCounters {
  const root = obj(body);
  if (shape === 'openai') {
    const u = obj(root?.['usage']);
    return compact({
      inputTokens: count(u?.['prompt_tokens']),
      outputTokens: count(u?.['completion_tokens']),
      cacheReadTokens: count(obj(u?.['prompt_tokens_details'])?.['cached_tokens']),
      reasoningTokens: count(obj(u?.['completion_tokens_details'])?.['reasoning_tokens']),
    });
  }
  if (shape === 'anthropic') {
    const u = obj(root?.['usage']);
    const uncached = count(u?.['input_tokens']);
    const cacheRead = count(u?.['cache_read_input_tokens']);
    const cacheWrite = count(u?.['cache_creation_input_tokens']);
    return compact({
      inputTokens: uncached === undefined ? undefined : uncached + (cacheRead ?? 0) + (cacheWrite ?? 0),
      outputTokens: count(u?.['output_tokens']),
      cacheReadTokens: cacheRead,
      cacheWriteTokens: cacheWrite,
    });
  }
  const m = obj(root?.['usageMetadata']);
  return compact({
    inputTokens: count(m?.['promptTokenCount']),
    outputTokens: count(m?.['candidatesTokenCount']),
    cacheReadTokens: count(m?.['cachedContentTokenCount']),
    reasoningTokens: count(m?.['thoughtsTokenCount']),
  });
}

const SUMMED = ['inputTokens', 'outputTokens', 'cacheReadTokens', 'cacheWriteTokens', 'reasoningTokens'] as const;

/**
 * Tek bir uzak işlemin (taslak ya da özet) kullanımını toplar. Adaptörler okunan her yanıtta `onUsage`,
 * her HTTP denemesinde `onAttempt` çağırır; birden çok yanıt okunduysa (ör. Azure sıcaklıksız yeniden deneme)
 * sayaçlar toplanır. Hiç deneme yoksa (yerel taslak) sonuç yoktur.
 */
export function createUsageCollector() {
  let attempts = 0;
  let total: ProviderUsageCounters = {};
  return {
    onAttempt(): void {
      attempts++;
    },
    onUsage(counters: ProviderUsageCounters): void {
      const next: ProviderUsageCounters = { ...total };
      for (const key of SUMMED) {
        const v = counters[key];
        if (v !== undefined) next[key] = (total[key] ?? 0) + v;
      }
      if (counters.finishReason !== undefined) next.finishReason = counters.finishReason.slice(0, 40);
      total = next;
    },
    result(): LlmUsage | undefined {
      if (attempts === 0) return undefined;
      const measured = total.inputTokens !== undefined && total.outputTokens !== undefined;
      return { status: measured ? 'measured' : 'unreported', ...total, attempts };
    },
  };
}
