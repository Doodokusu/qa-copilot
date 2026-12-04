import { expect, test } from '@playwright/test';

/**
 * Tasarım tokenlarında adı geçen fontlar GERÇEKTEN yüklenmeli (self-host, uzak istek yok).
 * Not: document.fonts.check() bilinmeyen aileler için de true döner; bu yüzden bildirilmiş FontFace
 * nesnelerinin durumuna bakılır.
 */
async function loadedFamilies(page: import('@playwright/test').Page): Promise<string[]> {
  return page.evaluate(async () => {
    await document.fonts.ready;
    return [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family.replace(/["']/g, ''));
  });
}

test.describe('Self-host fontlar', () => {
  test.use({ viewport: { width: 1280, height: 840 } });

  test('IBM Plex Sans (Variable) ilk açılışta yüklenir ve gövde metni onu kullanır', async ({ page }) => {
    const external: string[] = [];
    page.on('request', (r) => {
      if (!r.url().startsWith('http://127.0.0.1')) external.push(r.url());
    });
    await page.goto('/');
    expect(await loadedFamilies(page)).toContain('IBM Plex Sans Variable');
    const bodyFont = await page.evaluate(() => getComputedStyle(document.body).fontFamily);
    expect(bodyFont).toContain('IBM Plex Sans Variable');
    expect(external, 'uzak font/CDN isteği yapılmamalı').toEqual([]);
  });

  test('Türkçe karakterler (Ğ, ş, İ, ı, ö, ü, ç) IBM Plex Sans alt kümelerinin unicode-range kapsamındadır', async ({ page }) => {
    await page.goto('/');
    const missing = await page.evaluate(async () => {
      await document.fonts.ready;
      // Tarayıcı aralıkları normalleştirir ("U+100-2BA"): metin eşleşmesi yerine kod noktası kapsamı hesaplanır
      const ranges = [...document.fonts]
        .filter((f) => f.family.replace(/["']/g, '') === 'IBM Plex Sans Variable')
        .flatMap((f) => f.unicodeRange.split(',').map((r) => r.trim()))
        .map((r) => r.replace(/^U\+/i, '').split('-').map((h) => parseInt(h, 16)))
        .map(([lo, hi]) => [lo as number, (hi ?? lo) as number]);
      const covered = (cp: number) => ranges.some(([lo, hi]) => cp >= lo! && cp <= hi!);
      return [...'ĞğŞşİıÖöÜüÇç'].filter((ch) => !covered(ch.codePointAt(0)!));
    });
    expect(missing, 'IBM Plex Sans alt kümelerinde bulunmayan Türkçe harfler').toEqual([]);
  });

  test('JetBrains Mono (Variable) maskeleme rozetleri görününce yüklenir', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Örnek vakayla dene' }).click();
    await page.getByRole('button', { name: /Gizliliği Kontrol Et|Kontrol Et/ }).first().click();
    await expect.poll(async () => (await loadedFamilies(page)).includes('JetBrains Mono Variable')).toBe(true);
  });
});
