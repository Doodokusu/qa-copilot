import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

/**
 * Otomatik UI/UX, Erişilebilirlik (WCAG 2.1 AA), Yatay Taşma ve PII Sıfır-Sızıntı Testleri.
 * Hem 420px (Chrome Side Panel genişliği) hem 1280px (Tam Sayfa Web) görünümünde koşar.
 */

async function assertNoHorizontalOverflow(page: import('@playwright/test').Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow, 'Yatay taşma (horizontal overflow) olmamalıdır').toBeLessThanOrEqual(0);
}

async function assertWcagAA(page: import('@playwright/test').Page, label: string) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa'])
    .analyze();
  expect(
    results.violations,
    `WCAG 2.1 AA ihlali tespit edildi (${label}): ${JSON.stringify(results.violations, null, 2)}`,
  ).toEqual([]);
}

for (const vp of [
  { name: 'SidePanel-420px', width: 420, height: 780 },
  { name: 'Desktop-1280px', width: 1280, height: 840 },
]) {
  test.describe(`UI/UX & Erişilebilirlik Denetimi — ${vp.name}`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test('İlk açılış -> 3 Adımlı Akış (Yakala -> Kontrol Et -> Aktar) -> Ayarlar (Light & Dark) 0 ihlal', async ({
      page,
    }) => {
      await page.goto('/');

      // 1. İlk açılış (Zero-Confusion): Tek odak ve yatay taşma yok
      await expect(page.getByRole('heading', { name: 'Yeni bug kaydı oluştur' })).toBeVisible();
      await assertNoHorizontalOverflow(page);
      await assertWcagAA(page, `${vp.name} / İlk Açılış (Light)`);

      // Örnek vakayla başla
      await page.getByRole('button', { name: 'Örnek vakayla dene' }).click();

      // 2. Adım 1 (Yakala): Checkbox seçimi, teknik yapılandırma jargonu yok
      await expect(page.getByRole('heading', { name: 'Pakete dahil edilecek kanıtları seç' })).toBeVisible();
      await expect(page.locator('body')).not.toContainText('Azure OpenAI');
      await expect(page.locator('body')).not.toContainText('REST API v2');
      await assertNoHorizontalOverflow(page);
      await assertWcagAA(page, `${vp.name} / Adım 1 Yakala (Light)`);

      // 3. Adım 2 (Kontrol Et — Privacy Gate): Gerçek @qa-copilot/redaction çalıştı mı?
      await page.getByRole('contentinfo').getByRole('button', { name: /Kontrol Et/i }).click();
      await expect(page.getByRole('heading', { name: 'Temizlenen hassas verileri kontrol et' })).toBeVisible();
      await expect(page.locator('body')).toContainText('[REDACTED:HEADER_SECRET_1]');
      await expect(page.locator('body')).toContainText('[REDACTED:EMAIL_1]');
      await expect(page.locator('body')).toContainText('[REDACTED:JSON_SECRET_1]');
      // Ham PII ekranda görünmemeli!
      await expect(page.locator('body')).not.toContainText('10000000146');
      await expect(page.locator('body')).not.toContainText('ahmet.ornek@test.internal');
      await assertNoHorizontalOverflow(page);
      await assertWcagAA(page, `${vp.name} / Adım 2 Kontrol Et (Light)`);

      // 4. Adım 3 (Aktar — Draft Studio): Önizleme + Jira Wiki çıktısı ve 0 PII sızıntısı
      await page.getByRole('button', { name: /Taslağı Hazırla/i }).click();
      await expect(page.getByRole('heading', { name: 'Taslağı gözden geçir ve aktar' })).toBeVisible();
      await assertNoHorizontalOverflow(page);
      await assertWcagAA(page, `${vp.name} / Adım 3 Aktar Önizleme (Light)`);

      await page.getByRole('button', { name: 'Jira Wiki', exact: true }).click();
      const wikiText = await page.locator('pre.qc-code').innerText();
      expect(wikiText).toContain('h2. [WEB] POST /api/cart/coupon HTTP 500 hatası');
      expect(wikiText).toContain('[REDACTED:EMAIL_1]');
      expect(wikiText).not.toContain('10000000146');
      expect(wikiText).not.toContain('ahmet.ornek@test.internal');

      // 5. Ayarlar (Akıştan ayrı) & Koyu Tema (Dark Mode) WCAG AA Kontrast Denetimi
      await page.getByRole('button', { name: 'Ayarlar' }).click();
      await expect(page.getByRole('heading', { name: 'Ayarlar' })).toBeVisible();
      await assertNoHorizontalOverflow(page);
      await assertWcagAA(page, `${vp.name} / Ayarlar (Light)`);

      // Koyu temaya geç (Switch ile)
      await page.getByRole('switch', { name: 'Koyu Tema' }).click();
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
      await assertWcagAA(page, `${vp.name} / Ayarlar (Dark)`);

      // Teste dön ve Adım 3'ü Dark Mode'da da doğrula
      await page.getByRole('button', { name: /Teste Dön/i }).click();
      await assertNoHorizontalOverflow(page);
      await assertWcagAA(page, `${vp.name} / Adım 3 (Dark)`);
    });
  });
}
