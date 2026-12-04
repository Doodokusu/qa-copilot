/**
 * Shadow DOM içindeki form alanı değişikliklerini yakalar.
 *
 * Neden gerekli: yerel `change` olayı `composed: false` olduğundan shadow sınırını aşıp `document`
 * dinleyicisine ulaşmaz. `input` ve `focusout` ise `composed: true` olduğundan ulaşır. Bu izleyici
 * shadow içi alanı `input` ile "değişti" işaretler, `focusout`ta tek seferlik kaydeder.
 *
 * Açık DOM'daki (shadow dışı) alanlar `change` dinleyicisiyle zaten kaydedilir; çifte adım olmasın diye
 * yalnızca olay hedefi shadow'da retarget edilmişse (`composedPath()[0] !== ev.target`) izlenir.
 *
 * Alan DEĞERİ burada hiçbir yerde okunmaz (AGENTS.md §3).
 */
export interface ShadowInputTracker<T extends object> {
  /** `input` olayı: alan shadow içindeyse (retarget edilmişse) "değişti" diye işaretlenir. */
  markInput(realTarget: T, eventTarget: unknown): void;
  /** `focusout` olayı: işaretliyse işareti siler ve `true` döner (adım kaydedilmeli). */
  consumeOnFocusOut(realTarget: T): boolean;
}

export function createShadowInputTracker<T extends object>(): ShadowInputTracker<T> {
  const dirty = new WeakSet<T>();
  return {
    markInput(realTarget, eventTarget) {
      if (realTarget !== eventTarget) dirty.add(realTarget);
    },
    consumeOnFocusOut(realTarget) {
      if (!dirty.has(realTarget)) return false;
      dirty.delete(realTarget);
      return true;
    },
  };
}
