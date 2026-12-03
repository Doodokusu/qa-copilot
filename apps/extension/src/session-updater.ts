/**
 * Okuma-değiştirme-yazma işlemlerini tek bir promise zincirinde sıraya sokar.
 *
 * Neden? MV3 service worker'ında mesaj işleyicileri eşzamanlı çalışır. İki olay aynı eski durumu okuyup
 * ardından yazarsa sonuncu kazanır ve öteki güncelleme kaybolur (ör. tıklama ile aynı anda gelen 4xx).
 * Bu yardımcı her güncellemeyi öncekinin bitmesini bekleterek çalıştırır.
 *
 * - `mutate` yeni durumu döndürür; `null` dönerse kaydedilmez (mevcut durum çözülür).
 * - Bir güncellemenin hatası yalnızca kendi çağırana yansır, zinciri bozmaz.
 */
export function createSerialUpdater<T>(
  load: () => Promise<T>,
  save: (value: T) => Promise<unknown>,
): (mutate: (current: T) => T | null | Promise<T | null>) => Promise<T> {
  let tail: Promise<unknown> = Promise.resolve();

  return (mutate) => {
    const run = tail.then(async () => {
      const current = await load();
      const next = await mutate(current);
      if (next === null) return current;
      await save(next);
      return next;
    });
    tail = run.catch(() => undefined);
    return run;
  };
}
