import { describe, expect, it } from 'vitest';
import { MAX_BUNDLE_SCREENSHOTS, type EvidenceBundle, type EvidenceFile } from '@qa-copilot/core';
import {
  createBundleStore,
  createSessionScreenshotsStore,
  type KeyValueStore,
} from '../bundle-store.js';
import { buildBundleFromSession } from '../capture-guard.js';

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
