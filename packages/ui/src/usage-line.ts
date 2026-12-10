import { LlmUsageSchema } from '@qa-copilot/llm-adapters';

export interface UsageLine {
  /** AI bildiriminin altındaki tek satır. */
  text: string;
  /** Yerel tahmin: yalnızca `?` ipucunda gösterilir, ana satıra girmez. */
  estimate?: string;
}

const NUMBER = new Intl.NumberFormat('tr-TR');

/**
 * Sağlayıcının bildirdiği token kullanımını tek satıra çevirir (v0.4 T4). Alan konaktan (eklentide
 * mesajlaşmayla, şemasız) geldiği için önce `LlmUsageSchema` ile süzülür; uymazsa satır gösterilmez.
 * Yedek taslakta yalnızca okunabilmiş uzak kullanım gösterilir.
 */
export function describeLlmUsage(
  raw: unknown,
  opts: { usedFallback: boolean; estimatedTokens?: number | undefined },
): UsageLine | null {
  if (raw === undefined) return null;
  const parsed = LlmUsageSchema.safeParse(raw);
  if (!parsed.success) return null;
  const u = parsed.data;
  const estimate =
    opts.estimatedTokens !== undefined && Number.isFinite(opts.estimatedTokens) && opts.estimatedTokens > 0
      ? { estimate: `Yerel tahmin: ~${NUMBER.format(Math.round(opts.estimatedTokens))} token` }
      : {};
  const tries = u.attempts > 1 ? ` (${u.attempts} deneme)` : '';
  if (u.status === 'unreported' || u.inputTokens === undefined || u.outputTokens === undefined) {
    if (opts.usedFallback) return null;
    return { text: `Sağlayıcı token kullanımını bildirmedi${tries}.`, ...estimate };
  }
  const cache = u.cacheReadTokens ? ` (${NUMBER.format(u.cacheReadTokens)} önbellekten)` : '';
  const body = `${NUMBER.format(u.inputTokens)} giriş${cache}, ${NUMBER.format(u.outputTokens)} çıkış tokenı${tries}`;
  return { text: opts.usedFallback ? `Uzak deneme: ${body}` : body, ...estimate };
}
