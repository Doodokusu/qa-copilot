import { expect, test, type Page } from '@playwright/test';

/**
 * Düzen (layout) kapıları: piksel karşılaştırması yerine ÖLÇÜM yapar; bu yüzden işletim sistemi/font render farkından
 * etkilenmez ve CI'da çalışır. Tasarım analizinden (420px Side Panel) çıkan somut sorunları korur.
 */

async function openJiraExport(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Örnek vakayla dene' }).click();
  await page.getByRole('button', { name: 'Ayarlar' }).click();
  await page.getByRole('switch', { name: 'Bulgu ekranında Jira aktarımını göster' }).click();
  await page.getByRole('button', { name: /Teste Dön/i }).click();
  await page.getByRole('button', { name: /Bulgu Kaydı/ }).first().click(); // Jira geçişi Adım 3'tedir
  await page.getByRole('button', { name: /Jira'ya Aktar/i }).click();
  await expect(page.getByRole('heading', { name: "Jira'ya aktar" })).toBeVisible();
}

const box = async (loc: import('@playwright/test').Locator) => {
  const b = await loc.boundingBox();
  if (!b) throw new Error('öğe görünür değil');
  return b;
};

test.describe('420px Side Panel düzeni', () => {
  test.use({ viewport: { width: 420, height: 780 } });

  test('dar ekranda (rehber paneli yok) adım satırı görünür kalır', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.qc-steps-hint')).toBeVisible();
  });

  test('Jira footer: en fazla 2 eylem, hiçbiri 3 satıra kırılmaz; bağlan bağlantısı sayfa içinde', async ({ page }) => {
    await openJiraExport(page);
    const footer = page.locator('.qc-footer');
    const actions = footer.locator('button, a');
    expect(await actions.count(), 'footer: 1 birincil + 1 ikincil (AGENTS.md §4.1/§4.4)').toBeLessThanOrEqual(2);
    for (const el of await actions.all()) {
      expect((await box(el)).height, 'footer eylemi çok satıra kırılmamalı').toBeLessThanOrEqual(44);
    }
    // PAT yokken doğrudan aktarım yolu sayfa içinde, Ayarlar'a götüren bağlantı olarak durur
    const connect = page.locator('main').getByRole('button', { name: /Ayarlar.*bağlan|bağlan/i });
    await expect(connect).toBeVisible();
    await connect.click();
    await expect(page.getByRole('heading', { name: 'Ayarlar' })).toBeVisible();
  });

  test('Toast: sabit footer üzerine binmez ve ekran dışına taşmaz', async ({ page }) => {
    await openJiraExport(page);
    await page.evaluate(() => {
      const region = document.querySelector('.qc-toast-region')!;
      region.innerHTML = '<div class="qc-toast">Uzunca bir bildirim metni örneği burada görünür</div>';
    });
    const toast = await box(page.locator('.qc-toast'));
    const footer = await box(page.locator('.qc-footer'));
    expect(toast.y + toast.height, 'toast footerın üstünde kalmalı').toBeLessThanOrEqual(footer.y);
    expect(toast.x).toBeGreaterThanOrEqual(0);
    expect(toast.x + toast.width).toBeLessThanOrEqual(420);
  });

  test('Dokunma hedefleri: link-buton, segmentli kontrol ve stepper öğeleri en az 32px yüksek', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Örnek vakayla dene' }).click();
    for (const el of await page.locator('.qc-link-btn, .qc-step-item').all()) {
      expect((await box(el)).height, await el.innerText()).toBeGreaterThanOrEqual(32);
    }
    await page.getByRole('button', { name: 'Bulgu Kaydı', exact: false }).first().click();
    const seg = page.locator('.qc-seg button');
    expect(await seg.count()).toBeGreaterThan(0);
    for (const el of await seg.all()) expect((await box(el)).height).toBeGreaterThanOrEqual(32);
  });

  test('Stepper: tamamlanan adımın erişilebilir adı "tamamlandı" içerir (yalnızca renk/ikon değil)', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Örnek vakayla dene' }).click();
    await page.getByRole('button', { name: /Bulgu Kaydı/ }).first().click();
    await expect(page.getByRole('button', { name: /Yakala.*tamamlandı/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /Kontrol Et.*tamamlandı/ })).toBeVisible();
  });
});

test.describe('Koyu tema metin hiyerarşisi', () => {
  test.use({ colorScheme: 'dark', viewport: { width: 420, height: 780 } });

  test('--text-muted, --text-secondary ile aynı değildir ve ≥ 4.5:1 kontrast verir', async ({ page }) => {
    await page.goto('/');
    const v = await page.evaluate(() => {
      const cs = getComputedStyle(document.documentElement);
      const g = (n: string) => cs.getPropertyValue(n).trim();
      return { secondary: g('--text-secondary'), muted: g('--text-muted'), surface: g('--bg-surface'), subtle: g('--bg-subtle') };
    });
    expect(v.muted).not.toBe(v.secondary);
    const lum = (hex: string) => {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
    };
    const contrast = (a: string, b: string) => {
      const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
      return (hi! + 0.05) / (lo! + 0.05);
    };
    expect(contrast(v.muted, v.surface)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(v.muted, v.subtle)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(v.secondary, v.surface)).toBeGreaterThan(contrast(v.muted, v.surface)); // hiyerarşi: secondary daha belirgin
  });

  for (const scheme of ['light', 'dark'] as const) {
    test(`çift halkalı odak (focus-ring vs focus-ring-gap) ${scheme} temada ≥ 7:1 kontrast verir`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto('/');
      const ring = await page.evaluate(() => {
        const cs = getComputedStyle(document.documentElement);
        return {
          ring: cs.getPropertyValue('--focus-ring').trim(),
          gap: cs.getPropertyValue('--focus-ring-gap').trim(),
        };
      });
      const lum = (hex: string) => {
        const [r, g, b] = [1, 3, 5]
          .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
          .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
        return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
      };
      const [hi, lo] = [lum(ring.ring), lum(ring.gap)].sort((a, b) => b - a);
      expect((hi! + 0.05) / (lo! + 0.05)).toBeGreaterThanOrEqual(7);
    });
  }
});

test.describe('1280px Masaüstü düzeni ve hiza rayı', () => {
  test.use({ viewport: { width: 1280, height: 840 } });

  test('ilk açılış iki kolonlu düzenle görünür ve üst bar + ana başlık aynı sol eksende hizalanır', async ({ page }) => {
    await page.goto('/');
    const mainCol = await box(page.locator('.qc-onboarding-main'));
    const asideCol = await box(page.locator('.qc-onboarding-aside'));
    expect(asideCol.x, 'sağ rehber paneli ana bırakma alanının sağında olmalı').toBeGreaterThan(mainCol.x + 200);
    expect(Math.abs(asideCol.y - mainCol.y), 'iki kolon aynı üst hizada başlamalı').toBeLessThanOrEqual(4);

    const brand = await box(page.locator('.qc-brand'));
    const heading = await box(page.getByRole('heading', { name: 'Yeni bulgu kaydı oluştur' }));
    expect(Math.abs(brand.x - heading.x), 'marka ve ana başlık aynı sol rayda olmalı').toBeLessThanOrEqual(2);
  });

  test('sağ rehber paneli adımları anlatırken ana kolondaki tekrar eden adım satırı gizlenir', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('complementary', { name: 'Çalışma tezgâhı özeti' })).toBeVisible();
    await expect(page.locator('.qc-steps-hint')).toBeHidden();
  });

  test('aktif akışta üst bar, stepper ve sayfa başlığı aynı sol raydadır; Paket Özeti görünürdür', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Örnek vakayla dene' }).click();

    const brand = await box(page.locator('.qc-brand'));
    const stepper = await box(page.locator('.qc-stepper-inner'));
    const heading = await box(page.getByRole('heading', { name: 'Pakete dahil edilecek kanıtları seç' }));
    expect(Math.abs(brand.x - stepper.x), 'marka ve stepper aynı sol rayda olmalı').toBeLessThanOrEqual(2);
    expect(Math.abs(brand.x - heading.x), 'marka ve adım başlığı aynı sol rayda olmalı').toBeLessThanOrEqual(2);
    await expect(page.getByRole('complementary', { name: 'Paket Özeti' })).toBeVisible();
  });
});

test.describe('Bulgu kaydı ekranı: hizalama ve ölçek (320–1280px)', () => {
  for (const width of [320, 360, 420, 768, 1280]) {
    test(`${width}px: sekmeler eşit/aynı hizada, sayaçlar eşit, hiçbir şey taşmaz ve görsel kartın içinde kalır`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/');
      await page.getByRole('button', { name: 'Örnek vakayla dene' }).click();
      await page.getByRole('button', { name: /Bulgu Kaydını Hazırla|Kontrol Et/ }).first().click();
      await page.getByRole('button', { name: /Bulgu Kaydını Hazırla/ }).click();
      await expect(page.getByRole('heading', { name: 'Bulgu kaydın hazır' })).toBeVisible();
      await expect(page.getByRole('img', { name: 'Yakalanan ekran görüntüsü' })).toBeVisible();

      const problems = await page.evaluate(() => {
        const out: string[] = [];
        const tabs = [...document.querySelectorAll('.qc-tab')].map((t) => t.getBoundingClientRect());
        if (new Set(tabs.map((r) => Math.round(r.top))).size > 1) out.push('sekmeler aynı hizada değil');
        if (new Set(tabs.map((r) => Math.round(r.width))).size > 1) out.push('sekmeler eşit genişlikte değil');
        for (const t of document.querySelectorAll('.qc-tab')) {
          if (t.scrollWidth > t.clientWidth + 1) out.push(`sekme kırpılıyor: ${t.textContent}`);
        }
        const facts = [...document.querySelectorAll('.qc-facts li')];
        for (const f of facts) {
          for (const s of f.querySelectorAll('span')) {
            if (s.scrollWidth > s.clientWidth + 1) out.push(`sayaç etiketi kırpılıyor: ${s.textContent}`);
          }
        }
        const fig = document.querySelector('.qc-evidence-figure')!.getBoundingClientRect();
        const img = document.querySelector('.qc-evidence-img')!.getBoundingClientRect();
        if (img.right > fig.right + 0.5 || img.left < fig.left - 0.5) out.push('görsel kartından taşıyor');
        const card = document.querySelector('.qc-evidence')!.getBoundingClientRect();
        if (fig.right > card.right || fig.left < card.left) out.push('görsel çerçevesi karttan taşıyor');
        const nodes = [...document.querySelectorAll('.qc-timeline-node')].map((n) => Math.round(n.getBoundingClientRect().left));
        if (new Set(nodes).size > 1) out.push('zaman çizgisi düğümleri aynı eksende değil');
        const times = [...document.querySelectorAll('.qc-timeline-time')].map((n) => Math.round(n.getBoundingClientRect().left));
        if (new Set(times).size > 1) out.push('saat sütunu hizasız');
        if (document.documentElement.scrollWidth > document.documentElement.clientWidth) out.push('yatay taşma');
        return out;
      });
      expect(problems).toEqual([]);

      // Sekmeler klavyeyle çalışır: ok tuşu Markdown'a geçirir ve panel içeriği değişir
      await page.getByRole('tab', { name: 'Önizleme' }).focus();
      await page.keyboard.press('ArrowRight');
      await expect(page.getByRole('tab', { name: 'Markdown' })).toHaveAttribute('aria-selected', 'true');
      await expect(page.locator('pre.qc-code')).toContainText('# [WEB]');

      // Kanıt kartından görsel gizleme açılır ve Escape ile kapanır (odak yönetimi BlurModal testlerinde)
      await page.getByRole('button', { name: 'Görselde alan gizle' }).click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toHaveCount(0);
    });
  }
});

test.describe('Tüm ekranlar: taşma ve düğme etiketi taraması (320–1280px)', () => {
  const widths = [320, 360, 420, 768, 1280];
  for (const width of widths) {
    test(`${width}px: hiçbir ekranda yatay taşma, kırılan ya da kırpılan düğme/sekme/başlık yok`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      const sweep = async (label: string) => {
        await page.waitForTimeout(120);
        const problems = await page.evaluate(() => {
          const out: string[] = [];
          if (document.documentElement.scrollWidth > document.documentElement.clientWidth) out.push('yatay taşma');
          const sel = '.qc-btn, .qc-seg button, .qc-tab, .qc-step-item, .qc-header .qc-brand, .qc-footer *, .qc-pill';
          for (const el of document.querySelectorAll(sel)) {
            if (!(el as HTMLElement).offsetParent && getComputedStyle(el).position !== 'fixed') continue;
            const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
            for (let n = walker.nextNode(); n; n = walker.nextNode()) {
              const text = n.textContent?.trim();
              if (!text) continue;
              const range = document.createRange();
              range.selectNodeContents(n);
              const tops = new Set([...range.getClientRects()].map((r) => Math.round(r.top)));
              if (tops.size > 1) out.push(`satır kırılıyor: "${text.slice(0, 28)}"`);
            }
            if (el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflow === 'visible') {
              out.push(`içerik taşıyor: ${el.className} "${(el.textContent ?? '').trim().slice(0, 24)}"`);
            }
          }
          return out;
        });
        expect(problems, `${label} @ ${width}px`).toEqual([]);
      };

      await page.goto('/');
      await sweep('ilk açılış');
      await page.getByRole('button', { name: 'Örnek vakayla dene' }).click();
      await sweep('adım 1');
      await page.getByRole('button', { name: /Kontrol Et/ }).first().click();
      await sweep('adım 2');
      await page.getByRole('button', { name: /Bulgu Kaydını Hazırla/ }).click();
      await sweep('adım 3');
      await page.getByRole('button', { name: 'Ayarlar' }).click();
      await sweep('ayarlar');
      await page.getByRole('switch', { name: 'Bulgu ekranında Jira aktarımını göster' }).click();
      await sweep('ayarlar (Jira açık)');
      await page.getByRole('button', { name: /Teste Dön/i }).click();
      await page.getByRole('button', { name: /Jira'ya Aktar/i }).click();
      await sweep('Jira aktarımı');
    });
  }

  for (const width of [320, 360]) {
    test(`${width}px: PAT bağlı Jira footer tek satırda kalır ve yatay taşma üretmez`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/');
      await page.getByRole('button', { name: 'Örnek vakayla dene' }).click();
      await page.getByRole('button', { name: 'Ayarlar' }).click();
      await page.getByRole('switch', { name: 'Bulgu ekranında Jira aktarımını göster' }).click();
      const syntheticPat = ['test', 'session', 'jira', 'token'].join('-');
      await page.locator('#pref-jira-pat').fill(syntheticPat);
      await page.getByRole('button', { name: 'Kaydet', exact: true }).click();
      await page.getByRole('button', { name: /Teste Dön/i }).click();
      await page.getByRole('button', { name: /Bulgu Kaydı/ }).first().click();
      await page.getByRole('button', { name: /Jira'ya Aktar/i }).click();
      await expect(page.getByRole('heading', { name: "Jira'ya aktar" })).toBeVisible();

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, `PAT bağlı Jira @ ${width}px yatay taşma`).toBeLessThanOrEqual(0);

      const footer = page.locator('.qc-footer');
      const primary = footer.getByRole('button', { name: /Jira Kaydı Oluştur/i });
      await expect(primary).toBeVisible();
      for (const el of await footer.locator('button, a').all()) {
        expect((await box(el)).height, `PAT bağlı Jira footer eylemi @ ${width}px`).toBeLessThanOrEqual(44);
      }
    });
  }
});
