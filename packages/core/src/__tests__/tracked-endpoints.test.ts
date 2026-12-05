import { describe, expect, it } from 'vitest';
import { effectiveTrackedEndpoints, resolveCaptureSettings } from '../capture-settings.js';
import { filterNetworkRequests, isNoisyNetworkRequest, matchesTrackedEndpoint } from '../noise-filter.js';
import type { NetworkError } from '../schemas.js';

const req = (url: string, status = 500): NetworkError => ({ id: url, timestamp: '2026-01-01T00:00:00.000Z', method: 'GET', url, status });

describe('matchesTrackedEndpoint — izin listesi kalıpları', () => {
  it('pozitif: alan adı kalıbı kendisini ve alt alanlarını eşler', () => {
    expect(matchesTrackedEndpoint('https://api.kurum.com/x', ['api.kurum.com'])).toBe(true);
    expect(matchesTrackedEndpoint('https://v2.api.kurum.com/x', ['api.kurum.com'])).toBe(true);
    expect(matchesTrackedEndpoint('https://api.kurum.com/x', ['*.kurum.com'])).toBe(true);
    expect(matchesTrackedEndpoint('https://API.Kurum.com/x', ['https://api.kurum.com'])).toBe(true);
  });

  it('pozitif: host/yol kalıbı yol önekini segment sınırında eşler', () => {
    const p = ['gateway.kurum.com/v1/odeme'];
    expect(matchesTrackedEndpoint('https://gateway.kurum.com/v1/odeme', p)).toBe(true);
    expect(matchesTrackedEndpoint('https://gateway.kurum.com/v1/odeme/3ds?x=1', p)).toBe(true);
  });

  it('pozitif: yalnızca yol kalıbı her alan adında çalışır; port kalıbı host:port ile eşleşir', () => {
    expect(matchesTrackedEndpoint('https://a.test/graphql', ['/graphql'])).toBe(true);
    expect(matchesTrackedEndpoint('http://localhost:3000/api', ['localhost:3000'])).toBe(true);
  });

  it('negatif: benzer ama farklı alan adı, yol öneki veya port eşleşmez', () => {
    expect(matchesTrackedEndpoint('https://evilkurum.com/x', ['kurum.com'])).toBe(false);
    expect(matchesTrackedEndpoint('https://kurum.com.evil.test/x', ['kurum.com'])).toBe(false);
    expect(matchesTrackedEndpoint('https://gateway.kurum.com/v1/odemeler', ['gateway.kurum.com/v1/odeme'])).toBe(false);
    expect(matchesTrackedEndpoint('https://gateway.kurum.com/v2/odeme', ['gateway.kurum.com/v1/odeme'])).toBe(false);
    expect(matchesTrackedEndpoint('http://localhost:4000/api', ['localhost:3000'])).toBe(false);
  });

  it('negatif: ayrıştırılamayan URL ve boş kalıp eşleşmez', () => {
    expect(matchesTrackedEndpoint('not a url', ['a.test'])).toBe(false);
    expect(matchesTrackedEndpoint('https://a.test/x', ['', '   '])).toBe(false);
  });
});

describe('isNoisyNetworkRequest — trackedEndpoints', () => {
  const tracked = { trackedEndpoints: ['api.kurum.com'] };

  it('pozitif: izlenen servisin 5xx hatası korunur', () => {
    expect(isNoisyNetworkRequest(req('https://api.kurum.com/pay'), tracked)).toBe(false);
  });

  it('pozitif: izlenmeyen servisin 5xx hatası da gürültü sayılır', () => {
    expect(isNoisyNetworkRequest(req('https://cdn.baska.com/x'), tracked)).toBe(true);
  });

  it('negatif: liste boş ya da verilmemişse davranış değişmez', () => {
    expect(isNoisyNetworkRequest(req('https://cdn.baska.com/x'), { trackedEndpoints: [] })).toBe(false);
    expect(isNoisyNetworkRequest(req('https://cdn.baska.com/x'))).toBe(false);
  });

  it('negatif: ignoredDomains izin listesinden önceliklidir', () => {
    expect(
      isNoisyNetworkRequest(req('https://api.kurum.com/x'), { trackedEndpoints: ['kurum.com'], ignoredDomains: ['api.kurum.com'] }),
    ).toBe(true);
  });

  it('filterNetworkRequests: yalnızca izlenenler kalır, eleneni sayar', () => {
    const { kept, filteredCount } = filterNetworkRequests(
      [req('https://api.kurum.com/a'), req('https://x.test/b'), req('https://api.kurum.com/c', 0)],
      tracked,
    );
    expect(kept.map((k) => k.url)).toEqual(['https://api.kurum.com/a', 'https://api.kurum.com/c']);
    expect(filteredCount).toBe(1);
  });
});

describe('resolveCaptureSettings — trackedEndpoints', () => {
  it('varsayılan boştur ve geçersiz girdi temizlenir', () => {
    expect(resolveCaptureSettings(undefined).trackedEndpoints).toEqual([]);
    expect(resolveCaptureSettings({}).trackedEndpoints).toEqual([]);
    const r = resolveCaptureSettings({ trackedEndpoints: [' API.Kurum.com/V1 ', 7, '', 'x'.repeat(300), null] });
    expect(r.trackedEndpoints).toEqual(['api.kurum.com/v1']);
  });
});

describe('trackedEndpointsEnabled — aç/kapat anahtarı', () => {
  it('varsayılan kapalıdır; yalnızca açık true etkinleştirir', () => {
    expect(resolveCaptureSettings(undefined).trackedEndpointsEnabled).toBe(false);
    expect(resolveCaptureSettings({ trackedEndpointsEnabled: true }).trackedEndpointsEnabled).toBe(true);
    for (const bad of ['true', 1, null, {}, []]) {
      expect(resolveCaptureSettings({ trackedEndpointsEnabled: bad }).trackedEndpointsEnabled).toBe(false);
    }
  });

  it('pozitif: açıkken etkin liste kayıtlı listedir', () => {
    expect(effectiveTrackedEndpoints({ trackedEndpoints: ['a.test'], trackedEndpointsEnabled: true })).toEqual(['a.test']);
  });

  it('negatif: kapalıyken liste dolu olsa da kısıt uygulanmaz ve liste korunur', () => {
    const settings = resolveCaptureSettings({ trackedEndpoints: ['api.kurum.com'], trackedEndpointsEnabled: false });
    expect(settings.trackedEndpoints).toEqual(['api.kurum.com']);
    const effective = effectiveTrackedEndpoints(settings);
    expect(effective).toEqual([]);
    expect(isNoisyNetworkRequest(req('https://baska.test/x'), { trackedEndpoints: effective })).toBe(false);
  });
});
