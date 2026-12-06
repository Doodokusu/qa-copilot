import { describe, expect, it } from 'vitest';
import { parseHar } from '../parsers.js';

/**
 * İçe aktarılan HAR başka bir makinede, başka bir tarayıcıda kaydedilmiş olabilir. Ortam (tarayıcı, sürüm,
 * işletim sistemi, sayfa adresi) HAR'ın kendisinden okunur; okunamayan bilgi uydurulmaz.
 */
const UA = {
  chromeWin:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  edgeWin:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0',
  firefoxWin: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0',
};

const entry = (url: string, headers: Array<{ name: string; value: string }> = [], status = 500) => ({
  startedDateTime: '2026-12-06T10:00:00.000Z',
  request: { method: 'GET', url, headers },
  response: { status, content: { text: '{}' } },
});
const harOf = (log: Record<string, unknown>) => JSON.stringify({ log });

describe('parseHar — kaynak ortam HAR\'ın kendisinden okunur', () => {
  it('Chrome: istek başlığındaki User-Agent ve istemci ipuçları (sec-ch-ua-*) tarayıcıyı ve işletim sistemini verir', () => {
    const { sourceEnvironment } = parseHar(
      harOf({
        pages: [{ id: 'page_1', title: 'https://shop.test/checkout' }],
        entries: [
          entry('https://shop.test/checkout', [
            { name: 'user-agent', value: UA.chromeWin },
            { name: 'sec-ch-ua', value: '"Chromium";v="131", "Google Chrome";v="131", "Not_A Brand";v="24"' },
            { name: 'sec-ch-ua-platform', value: '"Windows"' },
            { name: 'sec-ch-ua-platform-version', value: '"15.0.0"' },
          ]),
        ],
      }),
    );
    expect(sourceEnvironment).toEqual({ browser: 'Chrome 131', os: 'Windows 11', url: 'https://shop.test/checkout' });
  });

  it('Edge, Chrome sanılmaz; başlık adı büyük/küçük harf duyarsızdır', () => {
    const { sourceEnvironment } = parseHar(harOf({ entries: [entry('https://shop.test/api', [{ name: 'User-Agent', value: UA.edgeWin }])] }));
    expect(sourceEnvironment.browser).toBe('Edge 131');
    expect(sourceEnvironment.os).toBe('Windows 10/11');
  });

  it('Firefox: User-Agent yoksa log.browser alanı kullanılır', () => {
    const { sourceEnvironment } = parseHar(
      harOf({ browser: { name: 'Firefox', version: '133.0' }, entries: [entry('https://shop.test/api')] }),
    );
    expect(sourceEnvironment.browser).toBe('Firefox 133');
    expect(sourceEnvironment.os).toBeUndefined();
  });

  it('sayfa başlığı adres değilse ilk isteğin adresi kullanılır (sorgu dizesiyle; maskeleme sonra yapılır)', () => {
    const { sourceEnvironment } = parseHar(
      harOf({
        pages: [{ id: 'page_1', title: 'Ödeme' }],
        entries: [entry('https://shop.test/checkout?step=2', [{ name: 'User-Agent', value: UA.firefoxWin }], 200), entry('https://shop.test/api/pay')],
      }),
    );
    expect(sourceEnvironment).toEqual({ browser: 'Firefox 133', os: 'Windows 10/11', url: 'https://shop.test/checkout?step=2' });
  });

  it('negatif: kaynak bilgisi taşımayan HAR için ortam uydurulmaz', () => {
    const { sourceEnvironment } = parseHar(harOf({ creator: { name: 'WebInspector', version: '537.36' }, entries: [] }));
    expect(sourceEnvironment).toEqual({});
  });
});
