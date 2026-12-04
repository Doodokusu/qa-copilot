import { describe, expect, it } from 'vitest';
import { TRACE_MAX_PER_KIND, TRACE_MAX_TICKS, traceTicksBetween } from '../trace-ticks.js';

const c = (stepsCount: number, errorsCount: number, noiseFilteredCount: number) => ({
  stepsCount,
  errorsCount,
  noiseFilteredCount,
});

describe('traceTicksBetween: sayaç farkından tık türü (protokol değişikliği yok)', () => {
  it('artış yoksa tık yok', () => {
    expect(traceTicksBetween(c(3, 1, 12), c(3, 1, 12))).toEqual([]);
  });

  it('her sayaç kendi türünü üretir: adım → step, hata → error, süzülen gürültü → noise', () => {
    expect(traceTicksBetween(c(3, 1, 12), c(4, 1, 12))).toEqual(['step']);
    expect(traceTicksBetween(c(3, 1, 12), c(3, 2, 12))).toEqual(['error']);
    expect(traceTicksBetween(c(3, 1, 12), c(3, 1, 13))).toEqual(['noise']);
  });

  it('aynı güncellemede sıra: gürültü, adım, hata (hata en sonda, vurgu için)', () => {
    expect(traceTicksBetween(c(0, 0, 0), c(1, 1, 1))).toEqual(['noise', 'step', 'error']);
  });

  it('olay patlamasında tür başına en çok TRACE_MAX_PER_KIND tık (hareket gürültüye dönmez)', () => {
    const ticks = traceTicksBetween(c(0, 0, 0), c(500, 0, 0));
    expect(ticks).toHaveLength(TRACE_MAX_PER_KIND);
    expect(new Set(ticks)).toEqual(new Set(['step']));
    expect(TRACE_MAX_TICKS).toBe(24);
  });

  it('azalma (sayaç sıfırlandı) tık üretmez', () => {
    expect(traceTicksBetween(c(9, 3, 40), c(0, 0, 0))).toEqual([]);
  });
});
