import {
  EvidenceBundleSchema,
  EvidenceFileSchema,
  MAX_BUNDLE_SCREENSHOTS,
  type EvidenceBundle,
  type EvidenceFile,
} from '@qa-copilot/core';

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
const SESSION_SHOTS_KEY = 'session_screenshots_v1';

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

/**
 * Canlı oturumda biriktirilen çoklu ekran görüntüleri (IndexedDB'de tutulur; chrome.storage.session 10 MB kotasını aşmaz).
 * Eşzamanlı kısayol basışlarında kayıp yaşanmaması için tüm yazmalar sıraya alınır.
 */
export function createSessionScreenshotsStore(kv: KeyValueStore) {
  let queue: Promise<unknown> = Promise.resolve();

  function enqueue<T>(fn: () => Promise<T>): Promise<T> {
    const run = queue.then(fn, fn);
    queue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  async function readValidated(): Promise<EvidenceFile[]> {
    const raw = await kv.get(SESSION_SHOTS_KEY);
    if (raw === undefined || raw === null) return [];
    if (!Array.isArray(raw)) {
      await kv.delete(SESSION_SHOTS_KEY).catch(() => undefined);
      return [];
    }
    const valid: EvidenceFile[] = [];
    for (const item of raw) {
      const parsed = EvidenceFileSchema.safeParse(item);
      if (!parsed.success) {
        await kv.delete(SESSION_SHOTS_KEY).catch(() => undefined);
        return [];
      }
      if (parsed.data.kind === 'screenshot') valid.push(parsed.data);
    }
    return valid;
  }

  return {
    loadAll(): Promise<EvidenceFile[]> {
      return enqueue(readValidated);
    },

    append(
      file: EvidenceFile,
      maxCount = MAX_BUNDLE_SCREENSHOTS,
    ): Promise<{ added: boolean; files: EvidenceFile[] }> {
      return enqueue(async () => {
        const validated = EvidenceFileSchema.parse(file);
        const current = await readValidated();
        if (current.length >= maxCount) {
          return { added: false, files: current };
        }
        const next = [...current, validated];
        await kv.set(SESSION_SHOTS_KEY, next);
        return { added: true, files: next };
      });
    },

    remove(id: string): Promise<EvidenceFile[]> {
      return enqueue(async () => {
        const current = await readValidated();
        const next = current.filter((f) => f.id !== id);
        if (next.length === 0) {
          await kv.delete(SESSION_SHOTS_KEY);
        } else {
          await kv.set(SESSION_SHOTS_KEY, next);
        }
        return next;
      });
    },

    clear(): Promise<void> {
      return enqueue(() => kv.delete(SESSION_SHOTS_KEY));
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
