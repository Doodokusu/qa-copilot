import { redactText, type RedactionOptions } from '@qa-copilot/redaction';

/** Bir rapor alanının değeri nereden geldi: yerel taslak, AI/BYO önerisi ya da kullanıcı düzenlemesi. */
export type FieldSource = 'auto' | 'ai' | 'edited';

/** Kullanıcı yazdıysa (boş string dahil) "edited"; dokunulmadıysa taslağın kaynağı. */
export function fieldSource(custom: string | null, hasExternalDraft: boolean): FieldSource {
  if (custom !== null) return 'edited';
  return hasExternalDraft ? 'ai' : 'auto';
}

/** Sayaç yalnızca sınıra yaklaşınca görünür: ≥ %90 near, sınırda full. */
export const LIMIT_NEAR_RATIO = 0.9;
export type LimitState = 'ok' | 'near' | 'full';

export function limitState(length: number, max: number): LimitState {
  if (length >= max) return 'full';
  return length >= max * LIMIT_NEAR_RATIO ? 'near' : 'ok';
}

/** Yazılan metinden rapora girmeden maskelenecek veri sayısı (rapora giren değer `redactText` ile aynı kuraldan geçer). */
export function maskedCountOf(text: string, options: RedactionOptions): number {
  return redactText(text, options).report.totalRedactions;
}

/** Binlik ayracı nokta (tr): 1800 → 1.800 (ICU'ya bağlı olmasın). */
export function formatCount(n: number): string {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}
