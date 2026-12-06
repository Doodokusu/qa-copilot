import type { CaptureLimitReason, ScreenshotIssue, TabContext } from './host-bridge.js';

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
    case 'permission-required':
      return 'Ekran görüntüsü için site erişim izni gerekli.';
    case 'restricted-page':
      return 'Bu sayfada ekran görüntüsü alınamaz; korumalı sayfa.';
    case 'capture-failed':
      return 'Ekran görüntüsü alınamadı; tekrar dene.';
    case 'tab-closed':
      return 'Kayıtlı sekme kapandı; ekran görüntüsü yok.';
    default:
      return '';
  }
}

/** Kayıtlı sekme arka plandaysa tek satırlık ipucu; kapanışı `screenshotIssue: 'tab-closed'` anlatır. */
export function tabContextMessage(context: TabContext | undefined): string {
  return context === 'background' ? 'Kayıtlı sekme arka planda.' : '';
}
