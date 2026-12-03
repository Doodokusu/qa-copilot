import { describe, expect, it } from 'vitest';
import { createSerialUpdater } from '../session-updater.js';

interface State {
  n: number;
  log: string[];
}

/** Gerçek chrome.storage gibi okuma/yazma arasında gecikme olan bellek içi depo. */
function slowStore(initial: State = { n: 0, log: [] }) {
  let value = initial;
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  return {
    get value() {
      return value;
    },
    load: async () => {
      await sleep(Math.random() * 3);
      return { ...value, log: [...value.log] };
    },
    save: async (next: State) => {
      await sleep(Math.random() * 3);
      value = next;
    },
  };
}

describe('createSerialUpdater — oturum yazma yarışı', () => {
  it('kontrol: sıra olmadan eşzamanlı okuma-yazma güncellemeleri kaybeder (sorunun kanıtı)', async () => {
    const store = slowStore();
    const naive = async () => {
      const cur = await store.load();
      await store.save({ ...cur, n: cur.n + 1 });
    };
    await Promise.all(Array.from({ length: 30 }, naive));
    expect(store.value.n).toBeLessThan(30);
  });

  it('pozitif: 100 eşzamanlı güncelleme hiçbirini kaybetmez ve gelen sırayla uygulanır', async () => {
    const store = slowStore();
    const update = createSerialUpdater(store.load, store.save);
    await Promise.all(
      Array.from({ length: 100 }, (_, i) => update((s) => ({ n: s.n + 1, log: [...s.log, `e${i}`] }))),
    );
    expect(store.value.n).toBe(100);
    expect(store.value.log).toEqual(Array.from({ length: 100 }, (_, i) => `e${i}`));
  });

  it('negatif: mutate null dönerse kaydedilmez ve mevcut durum döner', async () => {
    let saves = 0;
    const store = slowStore({ n: 5, log: [] });
    const update = createSerialUpdater(store.load, async (s) => {
      saves++;
      await store.save(s);
    });
    const result = await update(() => null);
    expect(result.n).toBe(5);
    expect(saves).toBe(0);
  });

  it('negatif: bir güncellemenin hatası zinciri bozmaz; sonraki işlemler yine çalışır', async () => {
    const store = slowStore();
    const update = createSerialUpdater(store.load, store.save);
    const failing = update(() => {
      throw new Error('boom');
    });
    const ok = update((s) => ({ ...s, n: s.n + 1 }));
    await expect(failing).rejects.toThrow('boom');
    await expect(ok).resolves.toMatchObject({ n: 1 });
  });

  it('negatif: yükleme veya kaydetme hatası çağırana yansır, sonrakini engellemez', async () => {
    let failSave = true;
    const update = createSerialUpdater(
      async () => ({ n: 0, log: [] }) as State,
      async () => {
        if (failSave) throw new Error('quota');
      },
    );
    await expect(update((s) => ({ ...s, n: 1 }))).rejects.toThrow('quota');
    failSave = false;
    await expect(update((s) => ({ ...s, n: 2 }))).resolves.toMatchObject({ n: 2 });
  });

  it('async mutate desteklenir ve sıra korunur', async () => {
    const store = slowStore();
    const update = createSerialUpdater(store.load, store.save);
    const slow = update(async (s) => {
      await new Promise((r) => setTimeout(r, 15));
      return { ...s, n: s.n + 10 };
    });
    const fast = update((s) => ({ ...s, n: s.n * 2 }));
    await Promise.all([slow, fast]);
    expect(store.value.n).toBe(20); // (0+10)*2: sıra bozulmadı
  });
});
