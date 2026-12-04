import type { CaptureLimitReason, ScreenshotIssue } from './host-bridge.js';

/** AGENTS.md §4.3: banner yığını yerine 5–8 kelimelik yalın yönlendirme; teknik jargon yok. */
export function captureLimitMessage(reason: CaptureLimitReason | undefined): string {
  switch (reason) {
    case 'no-host-permission':
      return 'Site izni verilmedi; yakalama sınırlı.';
    case 'restricted-page':
      return 'Bu sayfada yakalama yapılamaz; başka sekme dene.';
    case 'injection-failed':
      return 'Yakalama başlatılamadı; sayfayı yenileyip tekrar dene.';
    default:
      return '';
  }
}

export function screenshotIssueMessage(issue: ScreenshotIssue | undefined): string {
  switch (issue) {
    case 'background-tab':
      return 'Ekran görüntüsü alınamadı; sekme arka planda.';
    case 'capture-failed':
      return 'Ekran görüntüsü alınamadı; izni kontrol et.';
    case 'tab-closed':
      return 'Kayıtlı sekme kapandı; ekran görüntüsü yok.';
    default:
      return '';
  }
}
