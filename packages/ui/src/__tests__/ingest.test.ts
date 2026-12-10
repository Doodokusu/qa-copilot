import { describe, expect, it } from 'vitest';
import { NetworkErrorSchema, countPoorPerformance, performanceThresholdsOf, type EvidenceBundle } from '@qa-copilot/core';
import { dedupeBundleEvidenceIds, ingestEvidenceText, mergeIngestResult } from '../ingest.js';

const har = (entries: unknown[]) => JSON.stringify({ log: { entries } });
const harEntry = (over: Record<string, unknown> = {}) => ({
  startedDateTime: '2026-12-03T10:00:00.000Z',
  time: 5,
  request: { method: 'POST', url: 'https://a.test/api' },
  response: { status: 500, content: { text: '{}' } },
  ...over,
});

describe('ingestEvidenceText — dosya/pano içeriğinin sınıflandırılması', () => {
  it('cURL: yanıt bilinmediği için uydurma 500 yazılmaz (status 0 + açıklayıcı errorText)', () => {
    const r = ingestEvidenceText("curl -X POST 'https://a.test/x' -d 'a=1'", 'req.curl', 40);
    expect(r.networkErrors).toHaveLength(1);
    expect(r.networkErrors[0]?.status).toBe(0);
    expect(r.networkErrors[0]?.errorText).toMatch(/yanıt bilinmiyor/i);
    expect(r.networkErrors[0]?.method).toBe('POST');
    expect(NetworkErrorSchema.safeParse(r.networkErrors[0]).success).toBe(true);
    expect(r.files[0]?.kind).toBe('curl');
    expect(r.level).toBe('ok');
  });

  it('cURL: -d @dosya uyarısı kullanıcıya iletilir', () => {
    const r = ingestEvidenceText('curl https://a.test -d @p.json', 'x.curl', 10);
    expect(r.notice).toMatch(/p\.json/);
    expect(r.level).toBe('warn');
  });

  it('negatif: bozuk cURL sessizce yutulmaz; neden bildirilir ve düz metin olarak eklenir', () => {
    const r = ingestEvidenceText('curl -X POST', 'bad.curl', 12);
    expect(r.networkErrors).toHaveLength(0);
    expect(r.files[0]?.kind).toBe('text');
    expect(r.level).toBe('warn');
    expect(r.notice).toMatch(/cURL ayrıştırılamadı/);
  });

  it('HAR: hatalar ve elenen sayısı bildirilir; ham dosya metni 200 KB ile sınırlanır', () => {
    const big = 'y'.repeat(300_000);
    const r = ingestEvidenceText(har([harEntry({ response: { status: 500, content: { text: big } } }), null]), 't.har', 300_100);
    expect(r.networkErrors).toHaveLength(1);
    expect(r.files[0]?.kind).toBe('har');
    expect(r.files[0]?.contentText?.length).toBeLessThan(200_100);
    expect(r.files[0]?.contentText).toContain('kırpıldı');
    expect(r.files[0]?.sizeBytes).toBe(300_100); // gerçek boyut korunur
    expect(r.notice).toMatch(/1 bozuk girdi atlandı/);
  });

  it('negatif: bozuk HAR düz metin olarak eklenir ve neden bildirilir', () => {
    const r = ingestEvidenceText('{"log":{"entries":"yok"}}', 'b.har', 25);
    expect(r.files[0]?.kind).toBe('text');
    expect(r.notice).toBe("HAR dosyasında istek kaydı yok. Düz metin olarak eklendi; HAR'ı yeniden dışa aktarıp tekrar deneyebilirsin.");
  });

  it('bozuk HAR metni ne olduğunu ve ne yapılacağını jargon ve iç içe noktalama olmadan söyler', () => {
    const r = ingestEvidenceText('{ bu json değil', 'bozuk.har', 15);
    expect(r.notice).toBe("HAR dosyası yarım ya da bozuk. Düz metin olarak eklendi; HAR'ı yeniden dışa aktarıp tekrar deneyebilirsin.");
    expect(r.notice).not.toMatch(/JSON|\(|\.\)/);
  });

  it('Logcat: hata satırları konsol hatası olur; hatasız metin düz metin kanıtıdır', () => {
    const log = ingestEvidenceText('12-03 14:00:00.000  1  1 E Net: timeout', 'log.txt', 40);
    expect(log.consoleErrors).toHaveLength(1);
    expect(log.files[0]?.kind).toBe('logcat');
    const plain = ingestEvidenceText('sadece bir not', 'not.txt', 14);
    expect(plain.consoleErrors).toHaveLength(0);
    expect(plain.files[0]?.kind).toBe('text');
  });

  it('dosya kimlikleri benzersizdir (aynı milisaniyede art arda çağrı)', () => {
    const ids = new Set(Array.from({ length: 50 }, () => ingestEvidenceText('not', 'a.txt', 3).files[0]!.id));
    expect(ids.size).toBe(50);
  });

  it('boş içerik: hiçbir şey eklenmez ve uyarı verilir', () => {
    const r = ingestEvidenceText('   \n ', 'bos.txt', 0);
    expect(r.files).toHaveLength(0);
    expect(r.level).toBe('warn');
  });
});

describe('ingestEvidenceText — takım yakalama ayarları (team-config.capture)', () => {
  const entries = [
    harEntry({ request: { method: 'GET', url: 'https://analytics.kurum.internal/ping' }, response: { status: 500 } }),
    harEntry({ request: { method: 'GET', url: 'https://api.kurum.internal/orders' }, response: { status: 500 } }),
  ];

  it('pozitif: takımın ignoredDomains listesi HAR’da uygulanır', () => {
    const r = ingestEvidenceText(har(entries), 't.har', 100, { noise: { ignoredDomains: ['analytics.kurum.internal'] } });
    expect(r.networkErrors.map((e) => e.url)).toEqual(['https://api.kurum.internal/orders']);
    expect(r.noiseFilteredCount).toBe(1);
  });

  it('negatif: ayar verilmezse varsayılan liste kullanılır; kurum alan adı elenmez', () => {
    const r = ingestEvidenceText(har(entries), 't.har', 100);
    expect(r.networkErrors).toHaveLength(2);
  });

  it('pozitif: harLimits.maxErrors uygulanır ve bildirimde belirtilir', () => {
    const many = Array.from({ length: 5 }, (_, i) => harEntry({ request: { method: 'GET', url: `https://a.test/${i}` } }));
    const r = ingestEvidenceText(har(many), 't.har', 100, { harLimits: { maxErrors: 2 } });
    expect(r.networkErrors).toHaveLength(2);
    expect(r.notice).toMatch(/3 hata sınır nedeniyle alınmadı/);
  });
});

describe('mergeIngestResult — art arda içe aktarılan kanıtın kimlikleri pakette tekildir', () => {
  const emptyBundle = (): EvidenceBundle => ({
    id: 'bundle-t',
    createdAt: '2026-12-05T10:00:00.000Z',
    channel: 'api',
    environment: { platform: 'web' },
    steps: [],
    networkErrors: [],
    consoleErrors: [],
    files: [],
    noiseFilteredCount: 0,
  });
  const allIds = (b: EvidenceBundle) =>
    [b.steps, b.networkErrors, b.consoleErrors, b.files].flatMap((list) => list.map((item) => item.id));
  const harA = har([harEntry({ request: { method: 'GET', url: 'https://a.test/api/catalog' }, response: { status: 404 } })]);
  const harB = har([
    harEntry({ request: { method: 'POST', url: 'https://a.test/api/payment' }, response: { status: 503 } }),
    harEntry({ request: { method: 'POST', url: 'https://a.test/api/stock' }, response: { status: 500 } }),
  ]);
  const log = 'E/Payment: kart reddedildi\nE/Payment: zaman aşımı';

  it('iki HAR aynı har-N kimliklerini üretse de pakette her kimlik bir kez geçer', () => {
    const first = mergeIngestResult(emptyBundle(), ingestEvidenceText(harA, 'a.har', harA.length));
    const second = mergeIngestResult(first, ingestEvidenceText(harB, 'b.har', harB.length));
    const ids = allIds(second);
    expect(new Set(ids).size).toBe(ids.length);
    expect(second.networkErrors.map((n) => n.url)).toEqual([
      'https://a.test/api/catalog',
      'https://a.test/api/payment',
      'https://a.test/api/stock',
    ]);
  });

  it('pakette zaten duran kayıtların kimliği değişmez; yalnız çakışan yeni kayıt yeniden adlanır', () => {
    const first = mergeIngestResult(emptyBundle(), ingestEvidenceText(harA, 'a.har', harA.length));
    const second = mergeIngestResult(first, ingestEvidenceText(harB, 'b.har', harB.length));
    expect(second.networkErrors[0]!.id).toBe('har-1');
    expect(second.networkErrors[1]!.id).not.toBe('har-1');
    // Çakışmayan yeni kayıt kendi kimliğini korur
    expect(second.networkErrors[2]!.id).toBe('har-2');
  });

  it('çakışma yoksa gelen kimlikler aynen kalır', () => {
    const result = ingestEvidenceText(harB, 'b.har', harB.length);
    const merged = mergeIngestResult(emptyBundle(), result);
    expect(merged.networkErrors.map((n) => n.id)).toEqual(result.networkErrors.map((n) => n.id));
    expect(merged.files.map((f) => f.id)).toEqual(result.files.map((f) => f.id));
  });

  it('iki cihaz logu aynı log-N kimliklerini üretse de konsol kayıtları tekildir', () => {
    const first = mergeIngestResult(emptyBundle(), ingestEvidenceText(log, 'a.log', log.length));
    const second = mergeIngestResult(first, ingestEvidenceText(log, 'b.log', log.length));
    expect(second.consoleErrors).toHaveLength(4);
    const ids = allIds(second);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('yeni ad da pakette varsa sıradaki boş ad seçilir; ad kanıt kimliği biçimine uyar', () => {
    const base = emptyBundle();
    base.networkErrors = [
      { id: 'har-1', timestamp: 't', method: 'GET', url: 'https://a.test/x', status: 404 },
      { id: 'har-1-2', timestamp: 't', method: 'GET', url: 'https://a.test/y', status: 404 },
    ];
    const merged = mergeIngestResult(base, ingestEvidenceText(harA, 'a.har', harA.length));
    const added = merged.networkErrors[2]!.id;
    expect(['har-1', 'har-1-2']).not.toContain(added);
    expect(added).toMatch(/^[A-Za-z0-9._:-]{1,64}$/);
  });

  it('uzun kimlik çakışınca ek sığacak kadar kısaltılır; 64 karakter sınırı aşılmaz', () => {
    const longId = `har-${'x'.repeat(60)}`;
    const entry = { id: longId, timestamp: 't', method: 'GET', url: 'https://a.test/x', status: 404 };
    const base = { ...emptyBundle(), networkErrors: [entry] };
    const incoming = { ...ingestEvidenceText(harA, 'a.har', harA.length), networkErrors: [{ ...entry, url: 'https://a.test/y' }] };
    const added = mergeIngestResult(base, incoming).networkErrors[1]!.id;
    expect(added).not.toBe(longId);
    expect(added.length).toBeLessThanOrEqual(64);
    expect(added.endsWith('-2')).toBe(true);
  });

  it('gürültü sayacı ve diğer alanlar birleştirmede korunur', () => {
    const base = { ...emptyBundle(), noiseFilteredCount: 2 };
    const result = { ...ingestEvidenceText(harA, 'a.har', harA.length), noiseFilteredCount: 3 };
    const merged = mergeIngestResult(base, result);
    expect(merged.noiseFilteredCount).toBe(5);
    expect(merged.id).toBe('bundle-t');
  });

  it('dedupeBundleEvidenceIds: tüm kimlikler zaten tekilse aynı paket referansını döndürür', () => {
    const base = mergeIngestResult(emptyBundle(), ingestEvidenceText(harB, 'b.har', harB.length));
    expect(dedupeBundleEvidenceIds(base)).toBe(base);
  });

  it('dedupeBundleEvidenceIds: yinelenen har-1/log-1 kimliklerini tekilleştirir, ilkini ve çakışmayan har-1-2 kimliğini korur', () => {
    const legacy: EvidenceBundle = {
      ...emptyBundle(),
      steps: [{ id: 's-1', timestamp: 't', action: 'click', label: 'Öde' }],
      networkErrors: [
        { id: 'har-1', timestamp: 't', method: 'GET', url: 'https://a.test/1', status: 404 },
        { id: 'har-1', timestamp: 't', method: 'POST', url: 'https://a.test/2', status: 503 },
        { id: 'har-1-2', timestamp: 't', method: 'POST', url: 'https://a.test/3', status: 500 },
      ],
      consoleErrors: [
        { id: 'log-1', timestamp: 't', level: 'error', message: 'err-1' },
        { id: 'log-1', timestamp: 't', level: 'error', message: 'err-2' },
      ],
    };

    const deduped = dedupeBundleEvidenceIds(legacy);
    expect(deduped.networkErrors.map((n) => n.id)).toEqual(['har-1', 'har-1-3', 'har-1-2']);
    expect(deduped.consoleErrors.map((c) => c.id)).toEqual(['log-1', 'log-1-2']);
    expect(deduped.steps.map((s) => s.id)).toEqual(['s-1']);
  });

  it('dedupeBundleEvidenceIds: 64 karakter sınırını uzun yinelenen kimlikte de korur', () => {
    const longId = `har-${'x'.repeat(60)}`;
    const legacy: EvidenceBundle = {
      ...emptyBundle(),
      networkErrors: [
        { id: longId, timestamp: 't', method: 'GET', url: 'https://a.test/1', status: 404 },
        { id: longId, timestamp: 't', method: 'POST', url: 'https://a.test/2', status: 500 },
      ],
    };
    const deduped = dedupeBundleEvidenceIds(legacy);
    expect(deduped.networkErrors[0]!.id).toBe(longId);
    expect(deduped.networkErrors[1]!.id).not.toBe(longId);
    expect(deduped.networkErrors[1]!.id.length).toBeLessThanOrEqual(64);
    expect(deduped.networkErrors[1]!.id.endsWith('-2')).toBe(true);
  });
});

describe('HAR → performans kanıtı (web paneli; docs/15)', () => {
  const ok = (url: string, time: number) =>
    harEntry({ time, request: { method: 'GET', url }, response: { status: 200, content: { text: '{}' } } });

  it('eşiği aşan istekler sorgusuz adresle yavaş istek olur; statik dosya ve hızlı istek girmez', () => {
    const r = ingestEvidenceText(
      har([ok('https://a.test/api/odeme?email=ali@example.com', 6100), ok('https://a.test/api/stok', 200), ok('https://a.test/logo.png', 9000)]),
      't.har',
      100,
    );
    expect(r.performance?.slowRequests.map((s) => [s.url, s.durationMs])).toEqual([['https://a.test/api/odeme', 6100]]);
    expect(r.notice).toContain('1 yavaş istek');
  });

  it('ekip eşiği uygulanır ve kanıtla taşınır; eşiği aşan yoksa alan yok', () => {
    const lenient = ingestEvidenceText(har([ok('https://a.test/api/odeme', 6100)]), 't.har', 100, { performanceThresholds: { slowRequestMs: 10000 } });
    expect(lenient.performance?.thresholds).toEqual({ slowRequestMs: 10000 });
    expect(countPoorPerformance(lenient.performance!, performanceThresholdsOf(lenient.performance!))).toBe(0);
    expect(ingestEvidenceText(har([ok('https://a.test/api/stok', 300)]), 't.har', 100).performance).toBeUndefined();
    const strict = ingestEvidenceText(har([ok('https://a.test/api/stok', 600)]), 't.har', 100, { performanceThresholds: { slowRequestMs: 500 } });
    expect(strict.performance?.thresholds).toEqual({ slowRequestMs: 500 });
  });

  it('birleştirmede canlı ölçüm korunur, HAR yavaş istekleri en yavaştan eklenir', () => {
    const base = {
      id: 'b', createdAt: '2026-12-03T10:00:00.000Z', channel: 'web' as const, environment: { platform: 'web' as const },
      steps: [], networkErrors: [], consoleErrors: [], files: [], noiseFilteredCount: 0,
      performance: {
        pages: [{ id: 'page-1', url: 'https://a.test/', capturedAt: '2026-12-03T10:00:00.000Z', lcpMs: 4800 }],
        slowRequests: [{ id: 'r1', method: 'POST', url: 'https://a.test/x', durationMs: 2000, timestamp: '2026-12-03T10:00:00.000Z' }],
        stepWaits: [],
      },
    };
    const merged = mergeIngestResult(base, ingestEvidenceText(har([ok('https://a.test/api/odeme', 6100)]), 't.har', 100));
    expect(merged.performance?.pages).toHaveLength(1);
    expect(merged.performance?.slowRequests.map((s) => s.durationMs)).toEqual([6100, 2000]);
  });
});
