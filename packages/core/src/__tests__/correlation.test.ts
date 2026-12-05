import { describe, expect, it } from 'vitest';
import { MAX_CORRELATION_VALUE_CHARS, extractCorrelationIds, pickCorrelationHeaders } from '../correlation.js';

describe('pickCorrelationHeaders — yalnızca izin listesi okunur', () => {
  it('pozitif: izin listesindeki başlıklar okunur, değer kırpılır ve sınırlanır', () => {
    const headers: Record<string, string> = {
      'x-request-id': '  req-1  ',
      traceparent: '00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01',
      'x-trace-id': 'x'.repeat(500),
    };
    const out = pickCorrelationHeaders((n) => headers[n]);
    expect(out?.['x-request-id']).toBe('req-1');
    expect(out?.traceparent).toContain('0af7651916cd43dd8448eb211c80319c');
    expect(out?.['x-trace-id']).toHaveLength(MAX_CORRELATION_VALUE_CHARS);
  });

  it('negatif: izin listesi dışındaki başlık (set-cookie dahil) asla istenmez', () => {
    const asked: string[] = [];
    pickCorrelationHeaders((n) => {
      asked.push(n);
      return null;
    });
    expect(asked).not.toContain('set-cookie');
    expect(asked).not.toContain('authorization');
    expect(asked).toHaveLength(8);
  });

  it('negatif: hiç kimlik yoksa, boş değerse ya da okuma hata verirse undefined döner', () => {
    expect(pickCorrelationHeaders(() => null)).toBeUndefined();
    expect(pickCorrelationHeaders(() => '   ')).toBeUndefined();
    expect(
      pickCorrelationHeaders(() => {
        throw new Error('erişilemez');
      }),
    ).toBeUndefined();
  });
});

describe('extractCorrelationIds', () => {
  it('pozitif: yanıt önce, istek sonra; ad büyük/küçük harf duyarsız', () => {
    const ids = extractCorrelationIds({
      responseHeaders: { 'X-Request-Id': 'r-1' },
      requestHeaders: { traceparent: 't-1' },
    });
    expect(ids).toEqual([
      { name: 'x-request-id', value: 'r-1' },
      { name: 'traceparent', value: 't-1' },
    ]);
  });

  it('aynı ad ve değer iki tarafta da varsa bir kez döner', () => {
    const ids = extractCorrelationIds({
      responseHeaders: { 'x-request-id': 'same' },
      requestHeaders: { 'X-REQUEST-ID': 'same' },
    });
    expect(ids).toHaveLength(1);
  });

  it('negatif: ilgisiz başlıklar ve boş değerler dışarıda kalır', () => {
    expect(
      extractCorrelationIds({
        responseHeaders: { 'content-type': 'json', 'x-request-id': ' ' },
        requestHeaders: { accept: '*/*' },
      }),
    ).toEqual([]);
    expect(extractCorrelationIds({})).toEqual([]);
  });
});
