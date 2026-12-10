import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PERFORMANCE_THRESHOLDS,
  EvidenceBundleSchema,
  FindingReviewSchema,
  PerformanceEvidenceSchema,
  PerformanceThresholdsSchema,
  PageVitalsReportSchema,
  buildPerformanceEvidence,
  performanceThresholdsOf,
  computeCls,
  computeInp,
  computeStepWaits,
  countPoorPerformance,
  formatDurationTr,
  pageVitalsFromReport,
  pickSlowRequests,
  pushRequestTiming,
  ratePerformance,
  resolvePerformanceThresholds,
  summarizePerformance,
  upsertPageVitals,
  type PerformanceEvidence,
} from '../index.js';

const T0 = Date.parse('2026-12-10T10:00:00.000Z');
const at = (ms: number) => new Date(T0 + ms).toISOString();
const req = (id: string, startMs: number, durationMs: number, extra: { method?: string; url?: string; status?: number } = {}) => ({
  id,
  method: extra.method ?? 'GET',
  url: extra.url ?? `https://shop.test/api/${id}`,
  ...(extra.status !== undefined ? { status: extra.status } : {}),
  durationMs,
  timestamp: at(startMs),
});

describe('ratePerformance — eşikler (iyi ≤ good, kötü > poor)', () => {
  const t = DEFAULT_PERFORMANCE_THRESHOLDS;
  it('LCP sınır değerleri', () => {
    expect(ratePerformance('lcpMs', 2500, t)).toBe('good');
    expect(ratePerformance('lcpMs', 2501, t)).toBe('needs-improvement');
    expect(ratePerformance('lcpMs', 4000, t)).toBe('needs-improvement');
    expect(ratePerformance('lcpMs', 4001, t)).toBe('poor');
  });
  it('CLS, INP ve istek süresi', () => {
    expect(ratePerformance('cls', 0.1, t)).toBe('good');
    expect(ratePerformance('cls', 0.26, t)).toBe('poor');
    expect(ratePerformance('inpMs', 200, t)).toBe('good');
    expect(ratePerformance('inpMs', 501, t)).toBe('poor');
    expect(ratePerformance('requestMs', 1000, t)).toBe('good');
    expect(ratePerformance('requestMs', 3000, t)).toBe('needs-improvement');
    expect(ratePerformance('requestMs', 3001, t)).toBe('poor');
  });
});

describe('resolvePerformanceThresholds — ekip ayarı varsayılanı ezer', () => {
  it('yalnızca verilen alanlar değişir; yavaş istek eşiği iyi eşiğini aşmaz', () => {
    const r = resolvePerformanceThresholds({ slowRequestMs: 800, lcpMs: { good: 2000, poor: 3000 } });
    expect(r.requestMs).toEqual({ good: 800, poor: 800 });
    expect(r.lcpMs).toEqual({ good: 2000, poor: 3000 });
    expect(r.cls).toEqual(DEFAULT_PERFORMANCE_THRESHOLDS.cls);
    expect(resolvePerformanceThresholds(undefined)).toEqual(DEFAULT_PERFORMANCE_THRESHOLDS);
  });
  it('şema: iyi eşiği kötüden büyük olamaz, bilinmeyen alan reddedilir', () => {
    expect(PerformanceThresholdsSchema.safeParse({ inpMs: { good: 600, poor: 500 } }).success).toBe(false);
    expect(PerformanceThresholdsSchema.safeParse({ tbtMs: 300 }).success).toBe(false);
    expect(PerformanceThresholdsSchema.safeParse({ slowRequestMs: 2500 }).success).toBe(true);
  });
});

describe('computeCls — oturum pencereleri', () => {
  it('1 sn boşluk yeni pencere açar; en büyük pencere CLS olur', () => {
    expect(computeCls([
      { startTime: 0, value: 0.05 },
      { startTime: 500, value: 0.05 },
      { startTime: 1600, value: 0.2 }, // 1,1 sn boşluk: yeni pencere
    ])).toBeCloseTo(0.2);
  });
  it('pencere 5 sn tavanını aşınca bölünür', () => {
    const shifts = Array.from({ length: 7 }, (_, i) => ({ startTime: i * 900, value: 0.1 }));
    // 0–4500 ms: 6 kayma (0,6), 5400 ms tavanı aştığı için yeni pencere
    expect(computeCls(shifts)).toBeCloseTo(0.6);
  });
  it('kullanıcı girdisinden hemen sonraki kayma sayılmaz', () => {
    expect(computeCls([{ startTime: 0, value: 0.4, hadRecentInput: true }, { startTime: 100, value: 0.01 }])).toBeCloseTo(0.01);
    expect(computeCls([])).toBe(0);
  });
});

describe('computeInp — en kötü etkileşim', () => {
  it('aynı etkileşimin olaylarından en uzunu alınır; kimliksiz olay sayılmaz', () => {
    expect(computeInp([
      { interactionId: 1, duration: 120 },
      { interactionId: 1, duration: 180 },
      { interactionId: 2, duration: 90 },
      { interactionId: 0, duration: 900 },
    ])).toBe(180);
    expect(computeInp([])).toBeUndefined();
  });
  it('50 ve üstü etkileşimde 98. yüzdelik: tek aykırı değer INP olmaz', () => {
    const events = Array.from({ length: 60 }, (_, i) => ({ interactionId: i + 1, duration: 100 }));
    events.push({ interactionId: 999, duration: 2000 });
    expect(computeInp(events)).toBe(100);
  });
});

describe('pickSlowRequests — en yavaş istekler', () => {
  it('iyi eşiğinin altı alınmaz, hata da girer, en yavaştan başlar, sınır uygulanır', () => {
    const out = pickSlowRequests([
      req('a', 0, 400),
      req('b', 100, 6100, { method: 'POST', url: 'https://shop.test/api/odeme', status: 200 }),
      req('c', 200, 1500, { status: 503 }),
      req('d', 300, 3200),
    ], DEFAULT_PERFORMANCE_THRESHOLDS, 2);
    expect(out.map((r) => r.id)).toEqual(['b', 'd']);
  });
  it('süresi olmayan istek yok sayılır', () => {
    expect(pickSlowRequests([{ ...req('x', 0, 0), durationMs: undefined }], DEFAULT_PERFORMANCE_THRESHOLDS)).toEqual([]);
  });
});

describe('computeStepWaits — adımdan sonra başlayan istekler', () => {
  const steps = [
    { id: 's1', timestamp: at(0), action: 'click' as const },
    { id: 's2', timestamp: at(10_000), action: 'click' as const },
    { id: 's3', timestamp: at(10_400), action: 'input' as const },
  ];
  it('1 sn içinde başlayan istekler adıma bağlanır; bekleme en geç bitene kadardır', () => {
    const waits = computeStepWaits(steps, [
      req('r1', 200, 6100), // s1'e bağlı: 6,3 sn bekleme
      req('r2', 900, 500),
      req('r3', 1100, 9000), // 1,1 sn sonra: bağlanmaz
    ], DEFAULT_PERFORMANCE_THRESHOLDS);
    expect(waits).toEqual([{ stepId: 's1', waitMs: 6300, requestCount: 2, slowestRequestId: 'r1' }]);
  });
  it('pencere bir sonraki adımda kapanır; giriş adımı bekleme üretmez', () => {
    const waits = computeStepWaits(steps, [
      req('r4', 10_100, 2000), // s2'ye bağlı
      req('r5', 10_500, 5000), // s3 (giriş) sonrası: s2'nin penceresi kapandı, girişe bağlanmaz
    ], DEFAULT_PERFORMANCE_THRESHOLDS);
    expect(waits).toEqual([{ stepId: 's2', waitMs: 2100, requestCount: 1, slowestRequestId: 'r4' }]);
  });
  it('iyi eşiğinin altındaki bekleme listelenmez', () => {
    expect(computeStepWaits(steps, [req('r6', 100, 300)], DEFAULT_PERFORMANCE_THRESHOLDS)).toEqual([]);
  });
});

describe('summarizePerformance — rapor ve AI için aynı satırlar', () => {
  const perf: PerformanceEvidence = {
    pages: [{ id: 'page-1', url: 'https://shop.test/odeme', capturedAt: at(0), lcpMs: 4800, cls: 0.02, inpMs: 180 }],
    slowRequests: [{ id: 'net-7', method: 'POST', url: 'https://shop.test/api/odeme', status: 200, durationMs: 6100, timestamp: at(200) }],
    stepWaits: [{ stepId: 's1', waitMs: 6300, requestCount: 2, slowestRequestId: 'net-7' }],
  };
  const labels = new Map([['s1', 'Ödemeyi tamamla düğmesine tıklandı']]);

  it('satırlar kimlikli, dereceli ve en fazla 5 tane', () => {
    const lines = summarizePerformance(perf, DEFAULT_PERFORMANCE_THRESHOLDS, labels);
    expect(lines.map((l) => [l.id, l.rating])).toEqual([
      ['perf-1', 'poor'],
      ['perf-2', 'poor'],
      ['perf-3', 'poor'],
    ]);
    expect(lines[0]!.text).toBe('"Ödemeyi tamamla düğmesine tıklandı" adımından sonra 6,3 sn bekleme (2 istek)');
    expect(lines[1]!.text).toBe('En yavaş istek: POST https://shop.test/api/odeme 6,1 sn');
    expect(lines[2]!.text).toBe('Sayfa https://shop.test/odeme: LCP 4,8 sn, CLS 0,02, INP 180 ms');
    expect(countPoorPerformance(perf, DEFAULT_PERFORMANCE_THRESHOLDS)).toBe(3);
  });

  it('boş kanıt satır üretmez', () => {
    expect(summarizePerformance({ pages: [], slowRequests: [], stepWaits: [] }, DEFAULT_PERFORMANCE_THRESHOLDS)).toEqual([]);
  });

  it('süre biçimi', () => {
    expect(formatDurationTr(180)).toBe('180 ms');
    expect(formatDurationTr(999.6)).toBe('1,0 sn');
    expect(formatDurationTr(6100)).toBe('6,1 sn');
  });
});

describe('şemalar — geriye uyum ve sınırlar', () => {
  it('performans alanı olmayan eski paket ve eski seçim geçer', () => {
    const bundle = { id: 'b', createdAt: at(0), channel: 'web', environment: { platform: 'web' }, steps: [], networkErrors: [], consoleErrors: [], files: [] };
    expect(EvidenceBundleSchema.safeParse(bundle).success).toBe(true);
    expect(EvidenceBundleSchema.safeParse({ ...bundle, performance: { pages: [], slowRequests: [], stepWaits: [] } }).success).toBe(true);
    const selected = { screenshot: true, errors: true, steps: true, files: false };
    expect(FindingReviewSchema.shape.selected.safeParse(selected).success).toBe(true);
    expect(FindingReviewSchema.shape.selected.safeParse({ ...selected, performance: true }).success).toBe(true);
  });
  it('sınır dışı değerler reddedilir', () => {
    const page = { id: 'p', url: 'https://x.test', capturedAt: at(0) };
    expect(PerformanceEvidenceSchema.safeParse({ pages: [{ ...page, lcpMs: -1 }], slowRequests: [], stepWaits: [] }).success).toBe(false);
    expect(PerformanceEvidenceSchema.safeParse({ pages: Array.from({ length: 11 }, () => page), slowRequests: [], stepWaits: [] }).success).toBe(false);
    expect(PerformanceEvidenceSchema.safeParse({ pages: [{ ...page, lcpElement: 'x'.repeat(121) }], slowRequests: [], stepWaits: [] }).success).toBe(false);
  });
});

describe('sayfa raporu → PageVitals ve paket alanı', () => {
  it('ham kayma ve etkileşimlerden CLS ve INP hesaplanır; aynı belge yerinde güncellenir', () => {
    const report = PageVitalsReportSchema.parse({
      pageId: 'page-abc-1',
      url: 'https://shop.test/odeme',
      lcpMs: 4800,
      lcpElement: 'img#hero',
      shifts: [{ startTime: 100, value: 0.02 }],
      interactions: [{ interactionId: 3, duration: 180 }],
    });
    const page = pageVitalsFromReport(report, at(0));
    expect(page).toMatchObject({ id: 'page-abc-1', lcpMs: 4800, cls: 0.02, inpMs: 180 });
    const pages = upsertPageVitals([page], { ...page, lcpMs: 5000 });
    expect(pages).toHaveLength(1);
    expect(pages[0]!.lcpMs).toBe(5000);
  });

  it('sayfa raporu sınırları: kimlik biçimi, girdi sayısı, bilinmeyen alan', () => {
    const base = { pageId: 'page-x', url: 'https://x.test', shifts: [], interactions: [] };
    expect(PageVitalsReportSchema.safeParse(base).success).toBe(true);
    expect(PageVitalsReportSchema.safeParse({ ...base, pageId: '../evil' }).success).toBe(false);
    expect(PageVitalsReportSchema.safeParse({ ...base, text: 'sayfa metni' }).success).toBe(false);
    expect(PageVitalsReportSchema.safeParse({ ...base, interactions: Array.from({ length: 301 }, (_, i) => ({ interactionId: i + 1, duration: 10 })) }).success).toBe(false);
  });

  it('ölçüm yoksa paket alanı yok; süre halkası sınırlıdır', () => {
    expect(buildPerformanceEvidence({ pages: [], steps: [], requests: [req('a', 0, 100)] })).toBeUndefined();
    const perf = buildPerformanceEvidence({
      pages: [],
      steps: [{ id: 's1', timestamp: at(0), action: 'click' }],
      requests: [req('a', 100, 4000)],
    });
    expect(perf?.slowRequests.map((r) => r.id)).toEqual(['a']);
    expect(perf?.stepWaits.map((w) => w.waitMs)).toEqual([4100]);
    expect(perf).not.toHaveProperty('thresholds');
    // Ekip eşiği hem süzmeye uygulanır hem kanıtla saklanır (rapor ve AI aynı dereceyi verir)
    const strict = buildPerformanceEvidence({ pages: [], steps: [], requests: [req('b', 0, 700)], thresholds: { slowRequestMs: 500 } });
    expect(strict?.slowRequests.map((r) => r.id)).toEqual(['b']);
    expect(strict?.thresholds).toEqual({ slowRequestMs: 500 });
    expect(PerformanceEvidenceSchema.safeParse(strict).success).toBe(true);
    expect(performanceThresholdsOf(strict!).requestMs).toEqual({ good: 500, poor: 500 });
    let ring: ReturnType<typeof pushRequestTiming> = [];
    for (let i = 0; i < 305; i += 1) ring = pushRequestTiming(ring, req(`r${i}`, i, 10));
    expect(ring).toHaveLength(300);
    expect(ring[0]!.id).toBe('r5');
  });
});
