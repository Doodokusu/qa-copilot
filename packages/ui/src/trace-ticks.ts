/**
 * İz şeridi için saf mantık: canlı kayıt sayaçlarının farkından tık türü çıkar (protokol değişikliği yok).
 * Hareket gürültüye dönmesin diye tür başına tık sayısı ve şeridin toplam uzunluğu sınırlıdır.
 */
export type TraceTickKind = 'noise' | 'step' | 'error';

export interface TraceCounters {
  stepsCount: number;
  errorsCount: number;
  noiseFilteredCount: number;
}

/** Şeritte aynı anda görünen en çok tık (eskiler soldan solarak çıkar). */
export const TRACE_MAX_TICKS = 24;
/** Tek bir güncellemede bir türden çıkabilecek en çok tık (olay patlamasında gerisi toplu). */
export const TRACE_MAX_PER_KIND = 3;

/** Sıra: gürültü, adım, hata (en önemli olan sağda, en yeni konumda). Azalma tık üretmez. */
export function traceTicksBetween(prev: TraceCounters, next: TraceCounters): TraceTickKind[] {
  const out: TraceTickKind[] = [];
  const push = (kind: TraceTickKind, delta: number) => {
    for (let i = 0; i < Math.min(Math.max(delta, 0), TRACE_MAX_PER_KIND); i++) out.push(kind);
  };
  push('noise', next.noiseFilteredCount - prev.noiseFilteredCount);
  push('step', next.stepsCount - prev.stepsCount);
  push('error', next.errorsCount - prev.errorsCount);
  return out;
}
