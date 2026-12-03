import { EvidenceBundleSchema, type EvidenceBundle } from '@qa-copilot/core';

/**
 * Yakalanan bulgunun (ekran görüntüsü dahil) kalıcılığı. chrome.storage.local ~10 MB ile sınırlıdır;
 * ekran görüntüleri bunu kolayca aşar, bu yüzden IndexedDB kullanılır. Depolama soyut bir arayüzün arkasındadır:
 * mantık bellek içi sahtesiyle birim test edilir, gerçek IndexedDB yolu e2e'de doğrulanır.
 */
export interface KeyValueStore {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown): Promise<void>;
  delete(key: string): Promise<void>;
}

const LATEST_KEY = 'latest_bundle_v1';

export function createBundleStore(kv: KeyValueStore) {
  return {
    /** Yalnızca SON bulgu saklanır (yenisi eskisinin üzerine yazar). Depolama hatası çağırana yansır. */
    async save(bundle: EvidenceBundle): Promise<void> {
      await kv.set(LATEST_KEY, bundle);
    },

    /** AGENTS.md §2: okunan kayıt şemadan geçmeden kullanılmaz; bozuksa silinir ve null döner. */
    async loadLatest(): Promise<EvidenceBundle | null> {
      const raw = await kv.get(LATEST_KEY);
      if (raw === undefined || raw === null) return null;
      const parsed = EvidenceBundleSchema.safeParse(raw);
      if (!parsed.success) {
        await kv.delete(LATEST_KEY).catch(() => undefined);
        return null;
      }
      return parsed.data;
    },

    async clear(): Promise<void> {
      await kv.delete(LATEST_KEY);
    },
  };
}

/** Tarayıcı IndexedDB üzerinde tek tablolu anahtar-değer deposu (service worker'da da çalışır). */
export function createIndexedDbKv(dbName = 'qa_copilot_bundles', storeName = 'kv'): KeyValueStore {
  const open = (): Promise<IDBDatabase> =>
    new Promise((resolve, reject) => {
      const req = indexedDB.open(dbName, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(storeName);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error('IndexedDB açılamadı'));
    });

  async function run<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    const db = await open();
    try {
      return await new Promise<T>((resolve, reject) => {
        const tx = db.transaction(storeName, mode);
        const req = fn(tx.objectStore(storeName));
        tx.oncomplete = () => resolve(req.result);
        tx.onerror = () => reject(tx.error ?? new Error('IndexedDB işlemi başarısız'));
        tx.onabort = () => reject(tx.error ?? new Error('IndexedDB işlemi iptal edildi'));
      });
    } finally {
      db.close();
    }
  }

  return {
    get: (key) => run('readonly', (s) => s.get(key)),
    set: async (key, value) => {
      await run('readwrite', (s) => s.put(value, key));
    },
    delete: async (key) => {
      await run('readwrite', (s) => s.delete(key));
    },
  };
}
