import { test as base, expect, type Page } from '@playwright/test';

export * from '@playwright/test';

/**
 * Tarayıcının sahte 4xx/5xx yanıtlar için kendi bastığı ağ satırı uygulama hatası değildir. Test bu yanıtları bilerek
 * üretir (Jira, AI ve HAR senaryoları); uygulamanın kendi console.error'ı ve yakalanmamış hatası korumaya takılır.
 */
const BROWSER_NETWORK_LINE = /^Failed to load resource: /;
const allowed = new WeakMap<Page, RegExp[]>();

/** Testin bilerek ürettiği konsol hatasına izin verir (desen dar tutulmalı). */
export function allowConsoleErrors(page: Page, ...patterns: RegExp[]) {
  allowed.set(page, [...(allowed.get(page) ?? []), ...patterns]);
}

/**
 * Her testte otomatik: sayfada uygulamanın konsol hatası veya yakalanmamış hata (Promise reddi dahil) oluşursa
 * test başarısız olur. Pano reddi gibi sessiz hatalar kullanıcıya ulaşmadan yakalanır.
 */
export const test = base.extend<{ consoleGuard: void }>({
  consoleGuard: [async ({ page }, use) => {
    const errors: string[] = [];
    const permitted = (text: string) => BROWSER_NETWORK_LINE.test(text) || (allowed.get(page) ?? []).some((re) => re.test(text));
    page.on('console', (message) => {
      if (message.type() === 'error' && !permitted(message.text())) errors.push(`konsol: ${message.text()}`);
    });
    page.on('pageerror', (error) => {
      if (!permitted(String(error))) errors.push(`yakalanmamış: ${String(error)}`);
    });
    await use();
    expect.soft(errors, 'uygulama konsolu hata vermemeli').toEqual([]);
  }, { auto: true }],
});
