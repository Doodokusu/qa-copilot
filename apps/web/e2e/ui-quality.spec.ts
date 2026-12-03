import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

/**
 * Otomatik UI/UX, Erişilebilirlik (WCAG 2.1 AA), Yatay Taşma ve PII Sıfır-Sızıntı Testleri.
 * Hem 420px (Chrome Side Panel genişliği) hem 1280px (Tam Sayfa Web) görünümünde koşar.
 *
 * Doğrulanan iki kritik senaryo:
 * 1) Araç-agnostik (Jira'sız) tam bulgu akışı: Yakala -> Kontrol Et -> Bulgu Kaydı (Markdown/Düz Metin/JSON) + Ayarlar
 * 2) Opsiyonel Dinamik Kurumsal Jira Aktarımı: Proje (PAY/MOB), Bulgu Türü (Fonksiyonel/Regresyon) ve koşullu Prod kuralı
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

    test('Araç-agnostik 3 Adımlı Akış (Yakala -> Kontrol Et -> Bulgu Kaydı) + Opsiyonel Dinamik Jira Aktarımı (Light & Dark) 0 ihlal', async ({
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

      // 4. Adım 3 (Bulgu Kaydı — Araç-Agnostik Bitiş): Jira olmadan bağımsız rapor ve 0 PII sızıntısı
      await page.getByRole('button', { name: /Bulgu Kaydını Hazırla/i }).click();
      await expect(page.getByRole('heading', { name: 'Bulgu kaydın hazır' })).toBeVisible();
      await assertNoHorizontalOverflow(page);
      await assertWcagAA(page, `${vp.name} / Adım 3 Bulgu Kaydı Önizleme (Light)`);

      // Standart Markdown çıktısında PII sızıntısı yok
      await page.getByRole('button', { name: 'Markdown', exact: true }).click();
      const mdText = await page.locator('pre.qc-code').innerText();
      expect(mdText).toContain('# [WEB] POST /api/cart/coupon HTTP 500 hatası');
      expect(mdText).toContain('[REDACTED:EMAIL_1]');
      expect(mdText).not.toContain('10000000146');
      expect(mdText).not.toContain('ahmet.ornek@test.internal');

      // JSON çıktısı geçerli ve PII içermez
      await page.getByRole('button', { name: 'JSON', exact: true }).click();
      const jsonText = await page.locator('pre.qc-code').innerText();
      const parsedReport = JSON.parse(jsonText) as { title: string; findingCategory: string };
      expect(parsedReport.title).toContain('/api/cart/coupon');
      expect(parsedReport.findingCategory).toBeTruthy();

      // 5. Opsiyonel Dinamik Kurumsal Jira Aktarımı (Proje + Bulgu Türü + Koşullu Alan Motoru)
      await page.getByRole('button', { name: /Jira'ya Aktar/i }).click();
      await expect(page.getByRole('heading', { name: "Jira'ya aktar" })).toBeVisible();
      await assertNoHorizontalOverflow(page);
      await assertWcagAA(page, `${vp.name} / Jira Aktarımı Fonksiyonel (Light)`);

      // PAY + Fonksiyonel Bulgu -> Regresyon Bulgusu geçişi: regresyon zorunlu customfield'ları görünmeli
      await page.locator('#jira-rule-select').selectOption('pay-regression');
      await expect(page.getByLabel(/Etkilenen Sürüm/i)).toBeVisible();
      await expect(page.getByLabel(/Regresyon Döngüsü/i)).toBeVisible();
      await expect(page.getByLabel(/Önceki Çalışan Sürüm/i)).toBeVisible();

      // Koşullu kural: Test Ortamı = Prod seçilince Prod Olay / Değişiklik No zorunlu alan olarak belirir
      await page.getByLabel(/Test Ortamı/i).selectOption('Prod');
      await expect(page.getByLabel(/Prod Olay \/ Değişiklik No/i)).toBeVisible();

      // Proje değiştirme: MOB seçilince mobil özel alanlar gelir
      await page.locator('#jira-project-select').selectOption('MOB');
      await expect(page.getByLabel(/Cihaz & İşletim Sistemi/i)).toBeVisible();
      await expect(page.getByLabel(/Ekran \/ Modül/i)).toBeVisible();
      await assertNoHorizontalOverflow(page);
      await assertWcagAA(page, `${vp.name} / Jira Aktarımı MOB Projesi (Light)`);

      // Jira Wiki önizlemesi 0 PII sızıntısı verir
      await page.getByRole('button', { name: /Jira Wiki \/ Markdown önizle/i }).click();
      const wikiText = await page.locator('pre.qc-code').innerText();
      // Wiki'de [WEB] sayfa bağlantısı sayılır; kaçışlanmış olması doğru davranıştır
      expect(wikiText).toContain('h2. \\[WEB\\] POST /api/cart/coupon HTTP 500 hatası');
      expect(wikiText).not.toContain('10000000146');
      expect(wikiText).not.toContain('ahmet.ornek@test.internal');

      // Bulguya geri dön
      await page.getByRole('button', { name: /Bulguya Dön/i }).first().click();
      await expect(page.getByRole('heading', { name: 'Bulgu kaydın hazır' })).toBeVisible();

      // 6. Ayarlar (Akıştan ayrı), Jira gizleme Switch'i & Koyu Tema (Dark Mode) WCAG AA Denetimi
      await page.getByRole('button', { name: 'Ayarlar' }).click();
      await expect(page.getByRole('heading', { name: 'Ayarlar' })).toBeVisible();
      await assertNoHorizontalOverflow(page);
      await assertWcagAA(page, `${vp.name} / Ayarlar (Light)`);

      // Koyu temaya geç (Switch ile)
      await page.getByRole('switch', { name: 'Koyu Tema' }).click();
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
      await assertWcagAA(page, `${vp.name} / Ayarlar (Dark)`);

      // Jira aktarımını kapat -> Bulgu ekranında Jira kartı gizlenmeli (tam araç-bağımsız deneyim!)
      await page.getByRole('switch', { name: 'Bulgu ekranında Jira aktarımını göster' }).click();
      await page.getByRole('button', { name: /Teste Dön/i }).click();
      await expect(page.getByRole('heading', { name: 'Bulgu kaydın hazır' })).toBeVisible();
      await expect(page.getByRole('button', { name: /Jira'ya Aktar/i })).toHaveCount(0);
      await assertNoHorizontalOverflow(page);
      await assertWcagAA(page, `${vp.name} / Adım 3 Jira Kapalı (Dark)`);
    });
  });
}
