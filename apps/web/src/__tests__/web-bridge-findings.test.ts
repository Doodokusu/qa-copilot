import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EvidenceBundle, FindingReview } from '@qa-copilot/core';
import { createSampleEvidenceBundle } from '@qa-copilot/ui';
import type { KeyValueStore } from '@qa-copilot/ui/finding-store';
import { createWebHostBridge } from '../web-bridge.js';

function memoryKv(): KeyValueStore & { data: Map<string, unknown> } {
  const data = new Map<string, unknown>();
  return {
    data,
    get: async (k) => data.get(k),
    set: async (k, v) => {
      data.set(k, structuredClone(v));
    },
    delete: async (k) => {
      data.delete(k);
    },
  };
}

/** Sentetik kişisel veri: geçerli sağlamalı TCKN ve e-posta (maskelenmeli), 11 haneli sipariş no (maskelenmemeli). */
function bundleWithPii(): EvidenceBundle {
  const bundle = createSampleEvidenceBundle();
  return {
    ...bundle,
    consoleErrors: [
      ...bundle.consoleErrors,
      {
        id: 'c-pii',
        timestamp: '14:20:09',
        level: 'error',
        message: 'Kullanıcı ayse.yilmaz@example.com TCKN 10000000146 sipariş 12345678901 kaydedilemedi',
      },
    ],
  };
}

function review(bundleId: string, over: Partial<FindingReview> = {}): FindingReview {
  return {
    bundleId,
    step: 3,
    selected: { screenshot: true, errors: true, steps: true, files: true },
    title: 'Ödeme toplamı görünmüyor',
    category: null,
    expected: null,
    actual: null,
    stepsToReproduce: ['Sepete git', 'Ödeme yap'],
    ...over,
  };
}

const storage = new Map<string, string>();
beforeEach(() => {
  vi.stubGlobal('window', {
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    localStorage: {
      getItem: (k: string) => storage.get(k) ?? null,
      setItem: (k: string, v: string) => void storage.set(k, v),
      removeItem: (k: string) => void storage.delete(k),
      clear: () => storage.clear(),
    },
  });
});

afterEach(() => {
  storage.clear();
  vi.unstubAllGlobals();
});

describe('createWebHostBridge — açık bulgu yenilemeden sonra geri gelir', () => {
  it('pozitif: kaydedilen paket ve düzenlemeler yeni köprüde (sayfa yenilemesi) geri yüklenir', async () => {
    const kv = memoryKv();
    const bundle = createSampleEvidenceBundle();
    const first = createWebHostBridge({ findingKv: kv });
    await first.savePendingBundle!(bundle);
    await first.saveFindingReview!(review(bundle.id, { stepsToReproduce: ['Sepete git', 'Kuponu uygula'] }));

    const afterReload = createWebHostBridge({ findingKv: kv });
    const restored = await afterReload.loadPendingBundle!();
    expect(restored?.bundle.id).toBe(bundle.id);
    expect(restored?.review?.stepsToReproduce).toEqual(['Sepete git', 'Kuponu uygula']);
    expect(restored?.review?.title).toBe('Ödeme toplamı görünmüyor');
  });

  it('pozitif: depoya yazılan pakette ve başlıkta ham kişisel veri yoktur', async () => {
    const kv = memoryKv();
    const bundle = bundleWithPii();
    const bridge = createWebHostBridge({ findingKv: kv });
    await bridge.savePendingBundle!(bundle);
    await bridge.saveFindingReview!(review(bundle.id, { title: 'ayse.yilmaz@example.com için ödeme hatası' }));
    const stored = JSON.stringify([...kv.data.values()]);
    expect(stored).not.toContain('ayse.yilmaz@example.com');
    expect(stored).not.toContain('10000000146');
  });

  it('oturum özeti başlığı da maskelenerek saklanır ve geri gelir', async () => {
    const kv = memoryKv();
    const bundle = createSampleEvidenceBundle();
    const bridge = createWebHostBridge({ findingKv: kv });
    await bridge.savePendingBundle!(bundle);
    await bridge.saveFindingReview!(review(bundle.id, { sessionCharterTitle: 'ayse.yilmaz@example.com kupon keşfi' }));
    expect(JSON.stringify([...kv.data.values()])).not.toContain('ayse.yilmaz@example.com');
    const restored = await createWebHostBridge({ findingKv: kv }).loadPendingBundle!();
    expect(restored?.review?.sessionCharterTitle).toMatch(/kupon keşfi$/);
  });

  it('negatif: TCKN’ye benzeyen 11 haneli sipariş numarası maskelenmeden kalır', async () => {
    const kv = memoryKv();
    const bundle = bundleWithPii();
    await createWebHostBridge({ findingKv: kv }).savePendingBundle!(bundle);
    expect(JSON.stringify([...kv.data.values()])).toContain('12345678901');
  });

  it('ekip ayarındaki özel maskeleme kuralı depoya yazmadan önce uygulanır', async () => {
    window.localStorage.setItem(
      'qa-copilot:team-config:v1',
      JSON.stringify({
        version: '1',
        teamName: 'QA',
        llm: { provider: 'mock', mode: 'serverless' },
        capture: { ignoredDomains: [], ignoredExtensions: [] },
        redaction: {
          enableBuiltinTckn: true,
          enableBuiltinIban: true,
          enableBuiltinCreditCard: true,
          enableBuiltinJwt: true,
          customRules: [{ name: 'Müşteri no', pattern: 'MUS-\\d{6}', placeholderPrefix: 'MUSTERI_NO' }],
        },
      }),
    );
    const kv = memoryKv();
    const bundle = createSampleEvidenceBundle();
    const withCustomer: EvidenceBundle = {
      ...bundle,
      consoleErrors: [...bundle.consoleErrors, { id: 'c-mus', timestamp: '14:20:10', level: 'error', message: 'MUS-123456 bulunamadı' }],
    };
    await createWebHostBridge({ findingKv: kv }).savePendingBundle!(withCustomer);
    const stored = JSON.stringify([...kv.data.values()]);
    expect(stored).not.toContain('MUS-123456');
    expect(stored).toContain('MUSTERI_NO');
  });

  it('Yeni kayıt depoyu temizler; sonraki açılışta bulgu gelmez', async () => {
    const kv = memoryKv();
    const bundle = createSampleEvidenceBundle();
    const bridge = createWebHostBridge({ findingKv: kv });
    await bridge.savePendingBundle!(bundle);
    await bridge.clearPendingBundle!();
    expect(await createWebHostBridge({ findingKv: kv }).loadPendingBundle!()).toBeNull();
  });

  it('Yeni kayıt sonrası silme bitmeden sayfa yenilenirse eski bulgu geri gelmez', async () => {
    const kv = memoryKv();
    const bundle = createSampleEvidenceBundle();
    await createWebHostBridge({ findingKv: kv }).savePendingBundle!(bundle);
    // Sayfa kapanırken IndexedDB silmesi yarıda kalır: silme hiç tamamlanmaz
    const stalled: KeyValueStore = { ...kv, delete: () => new Promise<void>(() => {}) };
    void createWebHostBridge({ findingKv: stalled }).clearPendingBundle!();
    expect(kv.data.size).toBeGreaterThan(0);

    const afterReload = createWebHostBridge({ findingKv: kv });
    expect(await afterReload.loadPendingBundle!()).toBeNull();
    expect(kv.data.size).toBe(0);
    // İşaret bir kez işlenir: sonra kaydedilen yeni bulgu normal geri gelir
    const next = { ...createSampleEvidenceBundle(), id: 'yeni-paket' };
    await afterReload.savePendingBundle!(next);
    expect((await createWebHostBridge({ findingKv: kv }).loadPendingBundle!())?.bundle.id).toBe('yeni-paket');
  });

  it('başka pakete ait düzenleme kaydedilmez ve hata olarak bildirilir', async () => {
    const kv = memoryKv();
    const bridge = createWebHostBridge({ findingKv: kv });
    await bridge.savePendingBundle!(createSampleEvidenceBundle());
    await expect(bridge.saveFindingReview!(review('baska-paket'))).rejects.toThrow('Bulgu taslağı kaydedilemedi.');
  });

  it('IndexedDB yoksa kalıcılık yöntemleri tanımsızdır (arayüz kayıt yok varsayar)', () => {
    const bridge = createWebHostBridge({ findingKv: null });
    expect(bridge.loadPendingBundle).toBeUndefined();
    expect(bridge.savePendingBundle).toBeUndefined();
  });
});

describe('createWebHostBridge — kaydedilemeyen bulguda kapatma uyarısı', () => {
  it('uyarı açılınca tek dinleyici eklenir, kapanınca aynı dinleyici kaldırılır', () => {
    const bridge = createWebHostBridge({ findingKv: null });
    bridge.setUnsavedWork!(true);
    bridge.setUnsavedWork!(true);
    const add = vi.mocked(window.addEventListener);
    expect(add).toHaveBeenCalledTimes(1);
    expect(add.mock.calls[0]![0]).toBe('beforeunload');
    const listener = add.mock.calls[0]![1] as (e: Event) => void;
    const event = { preventDefault: vi.fn(), returnValue: undefined as unknown };
    listener(event as unknown as Event);
    expect(event.preventDefault).toHaveBeenCalled();

    bridge.setUnsavedWork!(false);
    bridge.setUnsavedWork!(false);
    expect(vi.mocked(window.removeEventListener)).toHaveBeenCalledTimes(1);
    expect(vi.mocked(window.removeEventListener)).toHaveBeenCalledWith('beforeunload', listener);
  });
});
