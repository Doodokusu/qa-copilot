import { expect, test, type Locator, type Page } from '@playwright/test';

/**
 * Durum galerisi (SKILL §1 Temel 2, release-verify §4): beş zorunlu durum (boş, dolu, yükleniyor, hata, maskelendi)
 * gerçek uygulamada tetiklenir; her biri 320 / 420 / 1280 px'te, açık ve koyu temada **görünüyor mu** diye ölçülür
 * ve inceleme için görünür alanın görüntüsü (durum öğesi ekrana kaydırılmış hâlde; tam sayfa çekimde yapışkan çubuklar
 * sayfanın ortasına düşer) `test-results/state-gallery/` altına yazılır (git dışı).
 * Piksel karşılaştırması yapılmaz: görüntüler insan ve tasarım incelemesi içindir, kapı ölçümle çalışır.
 */
type Theme = 'light' | 'dark';
type State = 'bos' | 'dolu' | 'yukleniyor' | 'hata' | 'maskelendi';

async function open(page: Page, width: number, theme: Theme, extra: Record<string, unknown> = {}) {
  await page.setViewportSize({ width, height: 900 });
  await page.goto('/');
  await page.evaluate(
    ({ theme, extra }) => {
      const key = 'qa-copilot:ui-prefs:v1';
      const prefs = JSON.parse(localStorage.getItem(key) ?? '{}');
      localStorage.setItem(key, JSON.stringify({ ...prefs, theme, ...extra }));
    },
    { theme, extra },
  );
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
}

/** Tek seferlik giriş animasyonları (qc-fade, qc-enter) bitsin: ara opaklık "görünmüyor" sanılmasın. */
async function settle(page: Page) {
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity)
        .map((a) => a.finished.catch(() => undefined)),
    ),
  );
}

/** Durumu taşıyan öğe ekranda gerçekten görülebilir: boyutu var, görünür alana kayar, saydam değil. */
async function expectSeen(indicator: Locator, what: string) {
  await expect(indicator, `${what} DOM'da`).toHaveCount(1);
  // scrollIntoViewIfNeeded öğenin durmasını bekler; dönen gösterge hiç durmaz, bu yüzden DOM'un kendi kaydırması
  await indicator.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await settle(indicator.page());
  await expect(indicator, `${what} görünür`).toBeVisible();
  await expect(indicator, `${what} görünür alanda`).toBeInViewport();
  const m = await indicator.evaluate((el) => {
    const r = el.getBoundingClientRect();
    let opacity = 1;
    for (let n: Element | null = el; n; n = n.parentElement) opacity *= Number(getComputedStyle(n).opacity);
    return { w: r.width, h: r.height, opacity };
  });
  expect(m.w * m.h, `${what} alanı`).toBeGreaterThan(0);
  expect(m.opacity, `${what} opaklığı`).toBeGreaterThan(0.9);
}

async function shoot(page: Page, state: State, theme: Theme, width: number) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth), 'yatay taşma').toBe(false);
  await page.screenshot({ path: `${test.info().project.outputDir}/state-gallery/${state}-${width}-${theme}.png`, animations: 'disabled' });
}

async function toStep3(page: Page) {
  await page.getByRole('button', { name: 'Örnek vakayla dene' }).click();
  await page.getByRole('navigation', { name: 'Bulgu kaydı adımları' }).getByRole('button', { name: /Bulgu Kaydı/ }).click();
  await expect(page.getByRole('heading', { name: 'Bulgu kaydı' })).toBeVisible();
}

for (const theme of ['light', 'dark'] as const) {
  for (const width of [320, 420, 1280]) {
    test.describe(`Durum galerisi (${theme}, ${width}px)`, () => {
      test('boş: ilk açılış tek birincil eylemle sonraki adımı söyler', async ({ page }) => {
        await open(page, width, theme);
        await expectSeen(page.getByRole('heading', { name: 'Yeni bulgu kaydı oluştur' }), 'başlık');
        await expectSeen(page.getByRole('button', { name: 'Dosya seç', exact: true }), 'birincil eylem');
        await shoot(page, 'bos', theme, width);
      });

      test('dolu: örnek vakada kanıt seçimi', async ({ page }) => {
        await open(page, width, theme);
        await page.getByRole('button', { name: 'Örnek vakayla dene' }).click();
        await expectSeen(page.getByRole('heading', { name: 'Pakete dahil edilecek kanıtları seç' }), 'adım başlığı');
        await expectSeen(page.getByText(/\d+ hata yakalandı/), 'yakalanan hata sayısı');
        await shoot(page, 'dolu', theme, width);
      });

      test('maskelendi: gizlilik kontrolünde maskelenen değer rozeti', async ({ page }) => {
        await open(page, width, theme);
        await page.getByRole('button', { name: 'Örnek vakayla dene' }).click();
        await page.locator('footer .qc-btn-primary').click();
        await expectSeen(page.locator('main').getByText(/\[REDACTED:/).first(), 'maskeleme rozeti');
        await shoot(page, 'maskelendi', theme, width);
      });

      test('yükleniyor: AI beklemesinde dönen gösterge ve metin', async ({ page }) => {
        await page.route('http://localhost:11434/**', () => new Promise<void>(() => {}));
        await open(page, width, theme, { llmProvider: 'ollama' });
        await toStep3(page);
        await page.getByRole('button', { name: 'AI ile Geliştir' }).click();
        const waiting = page.getByRole('status', { name: 'AI yanıtı bekleniyor' });
        await expectSeen(waiting.locator('.qc-spin'), 'dönen gösterge');
        await expectSeen(waiting.getByText('AI yanıtı bekleniyor'), 'bekleme metni');
        await shoot(page, 'yukleniyor', theme, width);
      });

      test('hata: okunamayan HAR satır içi uyarı verir, ne olduğunu söyler ve akış kilitlenmez', async ({ page }) => {
        await open(page, width, theme);
        await page.locator('input[type="file"][accept*=".har"]').setInputFiles(`${test.info().project.testDir}/fixtures/bozuk.har`);
        const alert = page.getByRole('alert');
        await expectSeen(alert, 'hata uyarısı');
        await expect(alert).toContainText('HAR dosyası yarım ya da bozuk');
        // Çıkmaz yok: dosya düz metin olarak eklenir, uyarı kapatılabilir ve birincil eylem etkin kalır
        await expectSeen(alert.getByRole('button', { name: 'Uyarıyı kapat' }), 'uyarıyı kapatma');
        await expect(page.locator('footer .qc-btn-primary')).toBeEnabled();
        await shoot(page, 'hata', theme, width);
      });
    });
  }
}
