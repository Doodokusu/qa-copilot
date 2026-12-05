import { describe, expect, it } from 'vitest';
import { CAPTURED_BODY_LIMIT_CHARS, buildCurl } from '../curl-builder.js';
import { parseCurl } from '../parsers.js';

const base = { method: 'GET', url: 'https://api.kurum.com/v1/odeme?x=1' } as const;

describe('buildCurl — hatalı istekten cURL (bash)', () => {
  it('pozitif: GET en yalın biçimdedir, not satırı yoktur', () => {
    expect(buildCurl(base)).toBe("curl 'https://api.kurum.com/v1/odeme?x=1'");
  });

  it('pozitif: POST gövdesi ve başlıklar parseCurl ile geri okunur (gidiş-dönüş)', () => {
    const item = {
      method: 'POST',
      url: 'https://api.kurum.com/v1/odeme',
      requestHeaders: { 'Content-Type': 'application/json', 'x-request-id': 'abc-123' },
      requestBody: '{"tutar":120,"not":"it\'s ok"}',
    };
    const parsed = parseCurl(buildCurl(item));
    expect(parsed.method).toBe('POST');
    expect(parsed.url).toBe(item.url);
    expect(parsed.headers['Content-Type']).toBe('application/json');
    expect(parsed.headers['x-request-id']).toBe('abc-123');
    expect(parsed.body).toBe(item.requestBody);
  });

  it('pozitif: tek tırnak içeren değer kabuğu bozmaz', () => {
    const out = buildCurl({ ...base, requestHeaders: { 'x-note': "o'brien" } });
    expect(out).toContain(`'x-note: o'\\''brien'`);
  });

  it('pozitif: GET dışındaki yöntem -X ile yazılır', () => {
    expect(buildCurl({ ...base, method: 'delete' })).toContain('-X DELETE');
  });

  it('negatif: curl’ün kendi belirlediği ve geçersiz adlı başlıklar yazılmaz; satır sonu temizlenir', () => {
    const out = buildCurl({
      ...base,
      requestHeaders: { Host: 'a', 'Content-Length': '9', 'bad name': 'x', 'x-ok': 'a\nb' },
    });
    expect(out).not.toMatch(/Host|Content-Length|bad name/);
    expect(out).toContain("'x-ok: a b'");
  });

  it('maskelenmiş değer varsa not satırı uyarır ve yer tutucu aynen kalır', () => {
    const out = buildCurl({ ...base, requestHeaders: { authorization: 'Bearer [REDACTED:JWT_1]' } });
    expect(out.startsWith('# Not: [REDACTED:…] yer tutucularını')).toBe(true);
    expect(out).toContain('[REDACTED:JWT_1]');
  });

  it('negatif: maskesiz isteğe uyarı eklenmez', () => {
    expect(buildCurl({ ...base, requestHeaders: { accept: 'application/json' } })).not.toContain('# Not');
  });

  it('yakalama sınırındaki gövde için kısaltılmış olabilir notu verir; kısa gövdede vermez', () => {
    const long = 'a'.repeat(CAPTURED_BODY_LIMIT_CHARS);
    expect(buildCurl({ ...base, method: 'POST', requestBody: long })).toContain('kısaltılmış olabilir');
    expect(buildCurl({ ...base, method: 'POST', requestBody: 'kısa' })).not.toContain('kısaltılmış');
  });

  it('ikili/dosya gövde özeti komuta girmez ve nedeni söylenir', () => {
    const out = buildCurl({ ...base, method: 'POST', requestBody: '[ikili gövde: 2048 bayt]' });
    expect(out).not.toContain('--data-raw');
    expect(out).toContain('ikili/dosya');
  });
});
