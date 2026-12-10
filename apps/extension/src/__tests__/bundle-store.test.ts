import { describe, expect, it } from 'vitest';
import { MAX_BUNDLE_SCREENSHOTS, type EvidenceBundle, type EvidenceFile, type FindingReview } from '@qa-copilot/core';
import {
  createBundleStore,
  createSessionScreenshotsStore,
  type KeyValueStore,
} from '../bundle-store.js';
import { buildBundleFromSession } from '../capture-guard.js';
import { redactEvidenceBundle } from '@qa-copilot/redaction';

function memoryKv(initial: Record<string, unknown> = {}): KeyValueStore & { data: Map<string, unknown> } {
  const data = new Map<string, unknown>(Object.entries(initial));
  return {
    data,
    get: async (k) => data.get(k),
    set: async (k, v) => {
      data.set(k, structuredClone(v)); // IndexedDB gibi yapısal kopya
    },
    delete: async (k) => {
      data.delete(k);
    },
  };
}

const bundle = (id = 'ext-1'): EvidenceBundle => ({
  id,
  createdAt: '2026-12-03T18:00:00.000Z',
  channel: 'web',
  environment: { platform: 'web', browser: 'Chrome', url: 'https://a.test/x' },
  steps: [{ id: 's1', timestamp: '14:20:03', action: 'click', label: 'Kuponu Uygula' }],
  networkErrors: [],
  consoleErrors: [],
  files: [{ id: 'f1', name: 'shot.png', mimeType: 'image/png', sizeBytes: 3, kind: 'screenshot', dataUrl: 'data:image/png;base64,AAAA', blurredAreasCount: 0 }],
  noiseFilteredCount: 2,
});

describe('createBundleStore — yakalanan bulgunun kalıcılığı', () => {
  const email = 'ayse@example.test';
  const sensitiveBundle: EvidenceBundle = {
    ...bundle(),
    userNote: `Sipariş 12345678901 / ${email}`,
    networkErrors: [{ id: 'req-1', timestamp: '14:20:01', method: 'POST', url: '/checkout', status: 500, requestBody: JSON.stringify({ email }) }],
    consoleErrors: [{ id: 'error-1', timestamp: '14:20:02', level: 'error', message: 'Test kaydı', source: `https://app.test/${email}` }],
  };
  const review: FindingReview = {
    bundleId: sensitiveBundle.id,
    step: 3,
    selected: { screenshot: false, errors: true, steps: true, files: true },
    title: 'Ödeme hatası',
    category: null,
    expected: '',
    actual: `Hata ${email} için oluştu`,
  };

  it('yazmadan önce kanıtı ve taslağı maskeler; sıradan sipariş numarasını ve görseli korur', async () => {
    const kv = memoryKv();
    const store = createBundleStore(kv);
    await store.save(sensitiveBundle);
    await store.saveReview(review);
    const persisted = JSON.stringify([...kv.data.values()]);
    expect(persisted).not.toContain(email);
    expect(persisted).toContain('12345678901');
    const pending = await store.loadPending();
    expect(pending?.review).toMatchObject({ ...review, actual: 'Hata [REDACTED:EMAIL_1] için oluştu' });
    expect(pending?.bundle.files).toEqual(sensitiveBundle.files);
    expect(redactEvidenceBundle(pending!.bundle, { reportPreviouslyMasked: true }).report.byCategory.EMAIL).toBe(3);
    expect(sensitiveBundle.userNote).toContain(email);
  });

  it('ekip kurallarını diske yazmadan uygular ve mevcut maskeleme etiketlerini yeniden değiştirmez', async () => {
    const customRules = [{ name: 'Kurum vaka numarası', pattern: '\\bCASE-\\d+\\b|\\b77\\b|REDACTED', placeholderPrefix: 'CASE' }];
    const kv = memoryKv();
    const store = createBundleStore(kv, async () => ({ customRules }));
    await store.save({ ...bundle(), userNote: 'CASE-077 ile 77 numaralı senaryo; 12345678901 numaralı sipariş' });
    const first = (await store.loadLatest())!;
    expect(first.userNote).toBe('[REDACTED:CASE_1] ile [REDACTED:CASE_2] numaralı senaryo; 12345678901 numaralı sipariş');
    await store.save(first);
    expect(await store.loadLatest()).toEqual(first);
  });

  it('ön koşulları ve adımlara satırlar halinde girilen özel anahtarı yazmadan önce maskeler', async () => {
    const kv = memoryKv();
    const store = createBundleStore(kv);
    const pemBody = 'VGhpcyBpcyBvbmx5IGEgc3ludGhldGljIHRlc3QgZml4dHVyZS4=';
    const pemLines = [
      ['-----BEGIN', 'PRIVATE KEY-----'].join(' '),
      pemBody,
      ['-----END', 'PRIVATE KEY-----'].join(' '),
    ];
    await store.save(sensitiveBundle);
    await store.saveReview({ ...review, preconditions: [`Oturum ${email} ile açık`], stepsToReproduce: ['Sepeti aç', ...pemLines, 'Ödemeyi onayla'] });
    const persisted = JSON.stringify([...kv.data.values()]);
    expect(persisted).not.toContain(pemBody);
    expect(persisted).not.toContain(email);
    const restored = (await store.loadPending())?.review;
    expect(restored?.preconditions).toEqual(['Oturum [REDACTED:EMAIL_1] ile açık']);
    expect(restored?.stepsToReproduce).toEqual(['Sepeti aç', '[REDACTED:PRIVATE_KEY_1]', 'Ödemeyi onayla']);
  });

  it('maskeleme uzunluğu artırdığında taslağın kalan metnini kesmez', async () => {
    const store = createBundleStore(memoryKv());
    await store.save(sensitiveBundle);
    const ending = ' — sonuç';
    const title = 'a@b.co '.repeat(70) + ending;
    expect(title.length).toBeLessThan(500);
    await store.saveReview({ ...review, title });
    const restored = (await store.loadPending())?.review?.title;
    expect(restored).toContain('[REDACTED:EMAIL_1]');
    expect(restored?.endsWith(ending)).toBe(true);
  });

  it('eski ham paketi yeniden yazarken maskeler; bir önceki bulgunun geciken taslağını kabul etmez', async () => {
    const kv = memoryKv({ latest_bundle_v1: sensitiveBundle });
    const store = createBundleStore(kv);
    expect((await store.loadPending())?.bundle.userNote).toContain('[REDACTED:EMAIL_1]');
    expect(JSON.stringify([...kv.data.values()])).not.toContain(email);
    await store.saveReview(review);
    await store.save(bundle('new-finding'));
    await expect(store.saveReview(review)).resolves.toBe(false);
    expect(await store.loadPending()).toEqual({ bundle: bundle('new-finding') });
    await store.clear();
    expect(kv.data.size).toBe(0);
  });

  it('pozitif: kaydedilen bulgu aynen geri yüklenir (ekran görüntüsü dahil)', async () => {
    const store = createBundleStore(memoryKv());
    await store.save(bundle());
    expect(await store.loadLatest()).toEqual(bundle());
  });

  it('pozitif: yalnızca SON bulgu saklanır; yenisi eskisinin üzerine yazar', async () => {
    const store = createBundleStore(memoryKv());
    await store.save(bundle('ext-1'));
    await store.save(bundle('ext-2'));
    expect((await store.loadLatest())?.id).toBe('ext-2');
  });

  it('negatif: kayıt yoksa null döner', async () => {
    expect(await createBundleStore(memoryKv()).loadLatest()).toBeNull();
  });

  it('negatif (AGENTS.md §2): şemaya uymayan bozuk kayıt reddedilir ve silinir', async () => {
    const kv = memoryKv({ latest_bundle_v1: { id: '', steps: 'bozuk' } });
    const store = createBundleStore(kv);
    expect(await store.loadLatest()).toBeNull();
    expect(kv.data.size).toBe(0); // bozuk kayıt tekrar tekrar okunmasın
  });

  it('clear: kayıt silinir ve sonrasında null döner', async () => {
    const store = createBundleStore(memoryKv());
    await store.save(bundle());
    await store.clear();
    expect(await store.loadLatest()).toBeNull();
  });

  it('negatif: depolama hatası save/clear çağırana yansır (sessizce yutulmaz)', async () => {
    const failing: KeyValueStore = {
      get: async () => undefined,
      set: async () => {
        throw new Error('QuotaExceededError');
      },
      delete: async () => undefined,
    };
    await expect(createBundleStore(failing).save(bundle())).rejects.toThrow('QuotaExceededError');
  });
});

describe('buildBundleFromSession — oturumdan bulgu paketi', () => {
  const session = {
    steps: bundle().steps,
    networkErrors: [{ id: 'n1', timestamp: '1', method: 'GET', url: 'https://a.test/x', status: 500 }],
    consoleErrors: [{ id: 'c1', timestamp: '1', level: 'error' as const, message: 'TypeError' }],
    noiseFilteredCount: 7,
    tabUrl: 'https://old.test/',
  };
  const base = { session, browser: 'Chrome', files: [], now: new Date('2026-12-03T18:00:00.000Z'), idSuffix: 'abc' };

  it('performans: süre halkası ve sayfa ölçümünden paket alanı kurulur; ekip eşiği uygulanır, ölçüm yoksa alan yok', () => {
    expect(buildBundleFromSession(base)).not.toHaveProperty('performance');
    const timed = {
      ...session,
      steps: [{ id: 's1', timestamp: '2026-12-03T18:00:00.000Z', action: 'click' as const, label: 'Öde' }],
      requestTimings: [{ id: 'r1', method: 'POST', url: 'https://a.test/odeme', status: 200, durationMs: 900, timestamp: '2026-12-03T18:00:00.200Z' }],
      pageVitals: [{ id: 'page-1', url: 'https://a.test/', capturedAt: '2026-12-03T18:00:00.000Z', lcpMs: 4800 }],
    };
    const withDefaults = buildBundleFromSession({ ...base, session: timed });
    // 900 ms istek 1 sn eşiğinin altında kalır; ama adımdan 200 ms sonra başladığı için bekleme 1,1 sn olur
    expect(withDefaults.performance).toEqual({
      pages: timed.pageVitals,
      slowRequests: [],
      stepWaits: [{ stepId: 's1', waitMs: 1100, requestCount: 1, slowestRequestId: 'r1' }],
    });
    const strict = buildBundleFromSession({ ...base, session: timed, performanceThresholds: { slowRequestMs: 500 } });
    expect(strict.performance?.slowRequests.map((r) => r.id)).toEqual(['r1']);
    expect(strict.performance?.stepWaits).toEqual([{ stepId: 's1', waitMs: 1100, requestCount: 1, slowestRequestId: 'r1' }]);
  });

  it('pozitif: oturum verisini kopyalar; güncel sekme URL’i oturumunkine tercih edilir', () => {
    const b = buildBundleFromSession({ ...base, url: 'https://new.test/', viewport: '420×780' });
    expect(b.environment.url).toBe('https://new.test/');
    expect(b.environment.viewport).toBe('420×780');
    expect(b.networkErrors).toHaveLength(1);
    expect(b.noiseFilteredCount).toBe(7);
    expect(b.id).toBe(`ext-${base.now.getTime()}-abc`);
    expect(b.createdAt).toBe('2026-12-03T18:00:00.000Z');
    expect(b.steps).not.toBe(session.steps); // paylaşılan referans yok
  });

  it('pozitif: güncel URL yoksa oturumun tabUrl’i kullanılır; hiçbiri yoksa url alanı yazılmaz', () => {
    expect(buildBundleFromSession(base).environment.url).toBe('https://old.test/');
    const none = buildBundleFromSession({ ...base, session: { ...session, tabUrl: undefined } });
    expect('url' in none.environment).toBe(false);
  });

  it('pozitif: tarayıcı sürümü ve işletim sistemi pakete yazılır (Jira "Ortam"); yoksa os alanı yazılmaz', () => {
    const b = buildBundleFromSession({ ...base, browser: 'Edge 131', os: 'Windows 11' });
    expect(b.environment.browser).toBe('Edge 131');
    expect(b.environment.os).toBe('Windows 11');
    expect('os' in buildBundleFromSession(base).environment).toBe(false);
  });
});

describe('createSessionScreenshotsStore — canlı oturum çoklu ekran görüntüsü tamponu', () => {
  const shot = (id: string): EvidenceFile => ({
    id,
    name: `${id}.png`,
    mimeType: 'image/png',
    sizeBytes: 12,
    kind: 'screenshot',
    dataUrl: 'data:image/png;base64,AAAA',
    blurredAreasCount: 0,
  });

  it('pozitif: birden fazla ekran görüntüsünü sırayla biriktirir ve eşzamanlı yazmalarda kayıp vermez', async () => {
    const store = createSessionScreenshotsStore(memoryKv());
    await Promise.all([store.append(shot('s1')), store.append(shot('s2')), store.append(shot('s3'))]);
    const loaded = await store.loadAll();
    expect(loaded.map((f) => f.id)).toEqual(['s1', 's2', 's3']);
  });

  it('pozitif: üst sınırda (MAX_BUNDLE_SCREENSHOTS) yeni kareyi reddeder ve öncekileri korur', async () => {
    const store = createSessionScreenshotsStore(memoryKv());
    for (let i = 1; i <= MAX_BUNDLE_SCREENSHOTS; i++) {
      const res = await store.append(shot(`s${i}`));
      expect(res.added).toBe(true);
    }
    const overflow = await store.append(shot('s-overflow'));
    expect(overflow.added).toBe(false);
    expect(overflow.files).toHaveLength(MAX_BUNDLE_SCREENSHOTS);
  });

  it('pozitif: remove belirli kareyi kaldırır, son kare çıkınca anahtarı temizler; clear tümünü siler', async () => {
    const kv = memoryKv();
    const store = createSessionScreenshotsStore(kv);
    await store.append(shot('s1'));
    await store.append(shot('s2'));
    const afterOne = await store.remove('s1');
    expect(afterOne.map((f) => f.id)).toEqual(['s2']);
    const afterAll = await store.remove('s2');
    expect(afterAll).toEqual([]);
    expect(kv.data.size).toBe(0);

    await store.append(shot('s3'));
    await store.clear();
    expect(await store.loadAll()).toEqual([]);
  });

  it('negatif (AGENTS.md §2): şemaya uymayan veya dizi olmayan bozuk kayıt reddedilir ve temizlenir', async () => {
    const kv1 = memoryKv({ session_screenshots_v1: 'bozuk' });
    expect(await createSessionScreenshotsStore(kv1).loadAll()).toEqual([]);
    expect(kv1.data.size).toBe(0);

    const kv2 = memoryKv({ session_screenshots_v1: [{ id: '', kind: 'screenshot' }] });
    expect(await createSessionScreenshotsStore(kv2).loadAll()).toEqual([]);
    expect(kv2.data.size).toBe(0);
  });
});
