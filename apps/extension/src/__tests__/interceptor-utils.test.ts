import { describe, expect, it } from 'vitest';
import {
  absoluteUrl,
  inspectResponseBodyForErrors,
  isAbortError,
  readXhrBody,
  serializeRequestBody,
  shouldInspectForGraphQl,
  stackFromArgs,
} from '../interceptor-utils.js';

describe('isAbortError — iptal edilen istekler hata değildir', () => {
  it('pozitif: DOMException AbortError ve name=AbortError olan hatalar', () => {
    expect(isAbortError(new DOMException('aborted', 'AbortError'))).toBe(true);
    expect(isAbortError(Object.assign(new Error('x'), { name: 'AbortError' }))).toBe(true);
  });
  it('negatif: gerçek ağ hatası ve TimeoutError iptal sayılmaz', () => {
    expect(isAbortError(new TypeError('Failed to fetch'))).toBe(false);
    expect(isAbortError(new DOMException('t', 'TimeoutError'))).toBe(false);
    expect(isAbortError('AbortError')).toBe(false);
  });
});

describe('readXhrBody — responseType güvenli okunur', () => {
  it('pozitif: text/boş responseType için responseText; json için JSON metni', () => {
    expect(readXhrBody({ responseType: '', responseText: 'merhaba', response: null }, 100)).toBe('merhaba');
    expect(readXhrBody({ responseType: 'json', get responseText(): string { throw new Error('InvalidStateError'); }, response: { a: 1 } }, 100)).toBe('{"a":1}');
  });
  it('negatif: blob/arraybuffer içerik ve responseText fırlatması çökertmez; undefined döner', () => {
    expect(readXhrBody({ responseType: 'blob', get responseText(): string { throw new Error('InvalidStateError'); }, response: new Blob(['x']) }, 100)).toBeUndefined();
    expect(readXhrBody({ responseType: '', get responseText(): string { throw new Error('boom'); }, response: null }, 100)).toBeUndefined();
  });
  it('sınır: uzun gövde kesilir', () => {
    expect(readXhrBody({ responseType: 'text', responseText: 'x'.repeat(500), response: null }, 100)).toHaveLength(100);
  });
});

describe('absoluteUrl', () => {
  it('göreli yolu sayfa origin’iyle mutlaklaştırır; mutlak ve bozuk girdiyi korur', () => {
    expect(absoluteUrl('/api/x?a=1', 'https://shop.test/checkout')).toBe('https://shop.test/api/x?a=1');
    expect(absoluteUrl('https://b.test/y', 'https://shop.test/')).toBe('https://b.test/y');
    expect(absoluteUrl('http://[bozuk', 'https://shop.test/')).toBe('http://[bozuk');
  });
});

describe('shouldInspectForGraphQl — her JSON yanıtı okunmaz (performans)', () => {
  it('pozitif: JSON + POST veya graphql/gql/query yolu incelenir', () => {
    expect(shouldInspectForGraphQl('POST', 'https://a.test/api', 'application/json')).toBe(true);
    expect(shouldInspectForGraphQl('GET', 'https://a.test/graphql', 'application/json; charset=utf-8')).toBe(true);
    expect(shouldInspectForGraphQl('GET', 'https://a.test/v1/gql', 'application/json')).toBe(true);
  });
  it('negatif: GET JSON API, JSON olmayan içerik incelenmez', () => {
    expect(shouldInspectForGraphQl('GET', 'https://a.test/api/items', 'application/json')).toBe(false);
    expect(shouldInspectForGraphQl('POST', 'https://a.test/api', 'text/html')).toBe(false);
  });
});

describe('inspectResponseBodyForErrors — kırpma öncesi GraphQL hata tespiti', () => {
  it('pozitif: 2 KB üzerindeki 200 OK GraphQL errors[] yanıtı kırpılmadan yakalanır, özet 2000 karakterle sınırlanır', () => {
    const bigGraphQl = JSON.stringify({
      data: { items: 'a'.repeat(4000) },
      errors: [{ message: 'Yetkisiz sorgu' }],
    });
    const res = inspectResponseBodyForErrors(bigGraphQl, false, 2000);
    expect(res.isError).toBe(true);
    expect(res.responseBody?.length).toBe(2000);
  });

  it('negatif: 2 KB üzerindeki hatasız 200 OK GraphQL yanıtı hata sayılmaz', () => {
    const okGraphQl = JSON.stringify({ data: { items: 'a'.repeat(4000) } });
    const res = inspectResponseBodyForErrors(okGraphQl, false, 2000);
    expect(res.isError).toBe(false);
    expect(res.responseBody).toBeUndefined();
  });
});

describe('serializeRequestBody — string dışı gövdeler', () => {
  it('pozitif: string, URLSearchParams ve FormData (dosya adı değer yerine)', () => {
    expect(serializeRequestBody('{"a":1}', 100)).toBe('{"a":1}');
    expect(serializeRequestBody(new URLSearchParams({ a: '1', b: 'x y' }), 100)).toBe('a=1&b=x+y');
    const fd = new FormData();
    fd.append('title', 'Rapor');
    fd.append('file', new Blob(['secret-bytes']), 'ekran.png');
    const out = serializeRequestBody(fd, 200)!;
    expect(out).toContain('title=Rapor');
    expect(out).toContain('file=[dosya: ekran.png]');
    expect(out).not.toContain('secret-bytes');
  });
  it('negatif: ikili gövde boyut özeti olur, içerik okunmaz; null/undefined undefined döner', () => {
    expect(serializeRequestBody(new Uint8Array(10), 100)).toBe('[ikili gövde: 10 bayt]');
    expect(serializeRequestBody(new Blob(['abc']), 100)).toBe('[ikili gövde: 3 bayt]');
    expect(serializeRequestBody(undefined, 100)).toBeUndefined();
    expect(serializeRequestBody(null, 100)).toBeUndefined();
  });
});

describe('stackFromArgs', () => {
  it('ilk Error argümanının stack’ini sınırlayarak döndürür; Error yoksa undefined', () => {
    const err = new Error('boom');
    expect(stackFromArgs(['mesaj', err], 2000)).toContain('Error: boom');
    expect(stackFromArgs(['yalnız metin'], 2000)).toBeUndefined();
    expect(stackFromArgs([err], 10)?.length).toBeLessThanOrEqual(10);
  });
});
