import { describe, expect, it } from 'vitest';
import { NetworkErrorSchema } from '../schemas.js';
import { parseHar } from '../parsers.js';

const har = (entries: unknown[]) => JSON.stringify({ log: { entries } });
const e = (over: Record<string, unknown> = {}) => ({
  startedDateTime: '2026-12-03T10:00:00.000Z',
  time: 12,
  request: { method: 'POST', url: 'https://a.test/api' },
  response: { status: 500, statusText: 'ERR', content: { text: '{}' } },
  ...over,
});

describe('parseHar — gerçek tarayıcı HAR kayıtları', () => {
  it('pozitif: base64 kodlu yanıt gövdesi UTF-8 metne çözülür', () => {
    const text = Buffer.from('{"error":"çöktü"}', 'utf-8').toString('base64');
    const { errors } = parseHar(har([e({ response: { status: 500, content: { text, encoding: 'base64' } } })]));
    expect(errors[0]?.responseBody).toBe('{"error":"çöktü"}');
  });

  it('negatif: geçersiz base64 çökertmez; ham metin korunur', () => {
    const { errors } = parseHar(har([e({ response: { status: 500, content: { text: '%%%not-base64%%%', encoding: 'base64' } } })]));
    expect(errors[0]?.responseBody).toBe('%%%not-base64%%%');
  });

  it('pozitif: Chrome _error / _failureText status 0 hatasında errorText olur', () => {
    const { errors } = parseHar(har([e({ response: { status: 0, statusText: '', _error: 'net::ERR_CONNECTION_REFUSED' } })]));
    expect(errors[0]?.status).toBe(0);
    expect(errors[0]?.errorText).toBe('net::ERR_CONNECTION_REFUSED');
    const { errors: e2 } = parseHar(har([e({ response: { status: 0 }, _error: 'net::ERR_ABORTED' })]));
    expect(e2[0]?.errorText).toBe('net::ERR_ABORTED');
  });

  it('pozitif: postData.params (form gövdesi) gövde metnine çevrilir', () => {
    const { errors } = parseHar(
      har([e({ request: { method: 'POST', url: 'https://a.test/f', postData: { params: [{ name: 'a', value: '1' }, { name: 'b', value: 'x y' }] } } })]),
    );
    expect(errors[0]?.requestBody).toBe('a=1&b=x%20y');
  });

  it('pozitif: metin olarak gelen status ("500") sayıya çevrilir', () => {
    const { errors } = parseHar(har([e({ response: { status: '500' } })]));
    expect(errors[0]?.status).toBe(500);
  });

  it('gövde ve hata sayısı sınırlanır; kırpılma bildirilir', () => {
    const big = 'x'.repeat(60_000);
    const many = Array.from({ length: 80 }, (_, i) => e({ request: { method: 'GET', url: `https://a.test/${i}` }, response: { status: 500, content: { text: big } } }));
    const res = parseHar(har(many), {}, { maxErrors: 30, maxBodyChars: 20_000 });
    expect(res.errors).toHaveLength(30);
    expect(res.truncatedErrors).toBe(50);
    expect(res.errors[0]?.responseBody?.length).toBeLessThanOrEqual(20_000 + 40);
    expect(res.errors[0]?.responseBody).toContain('kırpıldı');
    for (const err of res.errors) expect(NetworkErrorSchema.safeParse(err).success).toBe(true);
  });

  it('negatif: sınır altındaki gövde ve hata sayısı olduğu gibi kalır; skippedEntries bozuk girdileri sayar', () => {
    const res = parseHar(har([null, e(), e()]));
    expect(res.errors).toHaveLength(2);
    expect(res.errors[0]?.responseBody).toBe('{}');
    expect(res.truncatedErrors).toBe(0);
    expect(res.skippedEntries).toBe(1);
  });

  it('pozitif: maxBodyChars üstündeki 200 OK GraphQL errors[] yanıtı kırpma öncesi yakalanır', () => {
    const bigGraphQl = JSON.stringify({
      data: { payload: 'x'.repeat(2000) },
      errors: [{ message: 'Yetkisiz işlem' }],
    });
    const res = parseHar(
      har([e({ response: { status: 200, content: { text: bigGraphQl } } })]),
      {},
      { maxBodyChars: 200 },
    );
    expect(res.errors).toHaveLength(1);
    expect(res.errors[0]?.status).toBe(200);
    expect(res.errors[0]?.errorText).toBe('GraphQL errors');
  });

  it('bağlam istendiğinde uygun 200 çağrılarını güvenli adresle ve hata listesinden bağımsız döndürür', () => {
    const res = parseHar(har([
      e({ request: { method: 'GET', url: 'https://a.test/api/order?filter=private#fragment' }, response: { status: 200, content: { text: '{"available":false}' } } }),
      e({ request: { method: 'GET', url: 'https://a.test/api/logo.png' }, response: { status: 200 } }),
      e({ request: { method: 'GET', url: 'https://a.test/outside' }, response: { status: 200 } }),
      e({ response: { status: 200, content: { text: '{"errors":[{"message":"fail"}]}' } } }),
      e(),
    ]), { trackedEndpoints: ['/api'] }, { maxSuccessfulRequests: 10 });

    expect(res.networkRequests).toEqual([{
      id: 'har-1', timestamp: '2026-12-03T10:00:00.000Z', method: 'GET',
      url: 'https://a.test/api/order', status: 200, durationMs: 12, responsePreview: '{"available":false}',
    }]);
    expect(res.errors.map((entry) => entry.id)).toEqual(['har-4', 'har-5']);
    expect(res.filteredCount).toBe(2);
  });

  it('negatif: JSON "null" girdisi TypeError fırlatmak yerine anlaşılır HAR hatası verir', () => {
    expect(() => parseHar('null')).toThrow('HAR dosyasında istek kaydı yok.');
  });
});
