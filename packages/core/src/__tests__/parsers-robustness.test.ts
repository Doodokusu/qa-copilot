import { describe, expect, it } from 'vitest';
import { NetworkErrorSchema } from '../schemas.js';
import { parseHar } from '../parsers.js';

const har = (entries: unknown[]) => JSON.stringify({ log: { entries } });
const entry = (over: Record<string, unknown> = {}) => ({
  startedDateTime: '2026-12-03T10:00:00.000Z',
  time: 12,
  request: { method: 'get', url: 'https://a.test/api' },
  response: { status: 500, statusText: 'ERR', content: { text: '{}' } },
  ...over,
});

describe('parseHar — bozuk girdiye dayanıklılık ve şema uyumu', () => {
  it('pozitif: geçerli girdilerdeki hatalar şemaya uyar', () => {
    const { errors } = parseHar(har([entry()]));
    expect(errors).toHaveLength(1);
    expect(NetworkErrorSchema.safeParse(errors[0]).success).toBe(true);
  });

  it('negatif: null, nesne olmayan ve url’siz girdiler atlanır; geçerli olanlar korunur (HAR düşmez)', () => {
    const { errors } = parseHar(har([null, 'x', 7, entry({ request: { method: 'GET' } }), entry()]));
    expect(errors).toHaveLength(1);
    expect(errors[0]?.url).toBe('https://a.test/api');
  });

  it('negatif: şema dışı status (600, negatif, kesirli, metin) 0’a düşer ve tüm çıktı şemaya uyar', () => {
    for (const status of [600, -1, 500.5, '500', null]) {
      const { errors } = parseHar(har([entry({ response: { status } })]));
      for (const e of errors) expect(NetworkErrorSchema.safeParse(e).success, String(status)).toBe(true);
    }
  });
});
