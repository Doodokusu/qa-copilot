import { describe, expect, it } from 'vitest';
import { bumpHostCount, hostFromUrl, topHosts, type HostCount } from '../hosts.js';
import { matchesTrackedEndpoint } from '../noise-filter.js';

describe('hostFromUrl', () => {
  it('pozitif: küçük harfli host[:port] döner', () => {
    expect(hostFromUrl('https://API.Kurum.com/v1/x?a=1')).toBe('api.kurum.com');
    expect(hostFromUrl('http://localhost:3000/api')).toBe('localhost:3000');
  });

  it('negatif: ayrıştırılamayan veya alan adsız URL null döner', () => {
    expect(hostFromUrl('not a url')).toBeNull();
    expect(hostFromUrl('')).toBeNull();
    expect(hostFromUrl('data:text/plain,hi')).toBeNull();
  });

  it('önerilen host, izleme kalıbı olarak aynı servisi eşler', () => {
    const host = hostFromUrl('http://localhost:3000/api/x') as string;
    expect(matchesTrackedEndpoint('http://localhost:3000/other', [host])).toBe(true);
    expect(matchesTrackedEndpoint('http://localhost:4000/other', [host])).toBe(false);
  });
});

describe('bumpHostCount / topHosts', () => {
  it('pozitif: aynı servis sayılır, girdi değişmez', () => {
    const start: HostCount[] = [];
    const a = bumpHostCount(start, 'https://a.test/1');
    const b = bumpHostCount(a, 'https://a.test/2');
    expect(b).toEqual([{ host: 'a.test', count: 2 }]);
    expect(start).toEqual([]);
    expect(a).toEqual([{ host: 'a.test', count: 1 }]);
  });

  it('negatif: geçersiz URL sayımı değiştirmez; dolu liste yeni servisi yok sayar, mevcutu sayar', () => {
    const base: HostCount[] = [{ host: 'a.test', count: 1 }];
    expect(bumpHostCount(base, 'garbage')).toEqual(base);
    expect(bumpHostCount(base, 'https://b.test/', 1)).toEqual(base);
    expect(bumpHostCount(base, 'https://a.test/', 1)).toEqual([{ host: 'a.test', count: 2 }]);
  });

  it('__proto__ alan adı anahtar çakışması üretmez', () => {
    const r = bumpHostCount([], 'http://__proto__/x');
    expect(r).toEqual([{ host: '__proto__', count: 1 }]);
  });

  it('topHosts: azalan sayı, eşitlikte alfabetik, sınırlı', () => {
    const list: HostCount[] = [
      { host: 'b.test', count: 2 },
      { host: 'a.test', count: 2 },
      { host: 'c.test', count: 9 },
    ];
    expect(topHosts(list, 2).map((h) => h.host)).toEqual(['c.test', 'a.test']);
  });
});
