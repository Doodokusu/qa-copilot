import { describeBrowserEnvironment, type BrowserEnvironment } from '@qa-copilot/core';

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

/**
 * Web panelinde yeni kanıt paketine yazılan tarayıcı ve işletim sistemi (eş zamanlı; yüksek doğruluklu
 * ipuçları beklenmez). Eklenti aynı bilgiyi servis çalışanında `collectBrowserEnvironment` ile toplar.
 */
export function panelBrowserEnvironment(): BrowserEnvironment {
  if (typeof navigator === 'undefined' || !navigator) return {};
  const nav = navigator as Navigator & {
    userAgentData?: { brands?: ReadonlyArray<{ brand: string; version: string }>; platform?: string };
  };
  return describeBrowserEnvironment({
    userAgent: nav.userAgent ?? '',
    brands: nav.userAgentData?.brands,
    platform: nav.userAgentData?.platform,
  });
}
