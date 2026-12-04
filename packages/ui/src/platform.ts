/** Apple aygıtlarında mı çalışıyoruz? (kısayol simgeleri ve yapıştırma tuşu için) */
export function isMacPlatform(): boolean {
  if (typeof navigator === 'undefined' || !navigator) return false;
  return /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent);
}

/** "Bulgu yakala" kısayolunun platforma uygun yazımı. */
export function captureShortcutLabel(): string {
  return isMacPlatform() ? '⌥⇧B' : 'Alt+Shift+B';
}

/** Ekran okuyucu için kısayolun okunuşu (⌥⇧B simgeleri iyi okunmaz); Windows/Linux'ta metin zaten okunur, boş döner. */
export function captureShortcutAriaLabel(): string {
  return isMacPlatform() ? 'Option Shift B' : '';
}
