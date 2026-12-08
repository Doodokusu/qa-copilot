import { expect, test, type Page, type Route } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

/**
 * Pilot bulgusu (HTTP 400 + sabit örnek proje) için uçtan uca bekçi.
 * Sahte bir Jira Data Center sunucusu (page.route) ile web panelinin gerçek ağ yolu koşar:
 * proje listesi -> kayıt tipi -> alan şeması -> Jira'nın zorunlu alanı -> okunur 400 -> başarılı kayıt.
 */
const JIRA = 'https://jira.e2e.test';

interface JiraMock {
  created: Array<Record<string, unknown>>;
  /** İlk oluşturma denemesi alan hatasıyla reddedilsin mi? */
  rejectFirstCreate: boolean;
  ambiguousCreate?: boolean;
  failFirstUpload?: boolean;
  uploads: number;
}

async function mockJira(page: Page): Promise<JiraMock> {
  const state: JiraMock = { created: [], rejectFirstCreate: true, uploads: 0 };
  const cors = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type, Accept, X-Atlassian-Token',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  };
  const json = (route: Route, body: unknown, status = 200) =>
    route.fulfill({ status, headers: { ...cors, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

  await page.route(`${JIRA}/**`, async (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const url = new URL(req.url());
    const path = url.pathname;

    if (path === '/rest/api/2/myself') {
      return json(route, { name: 'qa.pilot', displayName: 'QA Pilot' });
    }
    if (path === '/rest/api/2/project') {
      return json(route, [
        { key: 'WEB', name: 'Web Uygulaması' },
        { key: 'QA', name: 'Kalite Ekibi' },
      ]);
    }
    if (path === '/rest/api/2/issue/createmeta/QA/issuetypes') {
      return json(route, {
        values: [
          { id: '1', name: 'Görev' },
          { id: '2', name: 'Hata' },
          { id: '3', name: 'Alt Görev', subtask: true },
        ],
        isLast: true,
      });
    }
    if (path === '/rest/api/2/issue/createmeta/QA/issuetypes/2') {
      return json(route, {
        values: [
          { fieldId: 'summary', name: 'Özet', required: true, schema: { type: 'string', system: 'summary' } },
          {
            fieldId: 'customfield_7',
            name: 'Sorumlu Ekip',
            required: true,
            schema: { type: 'string', custom: 'com.atlassian.jira.plugin.system.customfieldtypes:textfield' },
          },
          {
            fieldId: 'priority',
            name: 'Öncelik',
            required: false,
            schema: { type: 'priority', system: 'priority' },
            allowedValues: [{ id: '1', name: 'High' }],
          },
          { fieldId: 'labels', name: 'Etiketler', required: false, schema: { type: 'array', items: 'string', system: 'labels' } },
        ],
        isLast: true,
      });
    }
    if (path === '/rest/api/2/search') return json(route, { issues: [] });
    if (path === '/rest/api/2/issue' && req.method() === 'POST') {
      if (state.ambiguousCreate) return json(route, {}, 504);
      if (state.rejectFirstCreate) {
        state.rejectFirstCreate = false;
        return json(route, { errorMessages: [], errors: { customfield_7: 'Bu ekip adı tanımlı değil.' } }, 400);
      }
      state.created.push(req.postDataJSON() as Record<string, unknown>);
      return json(route, { id: '10007', key: 'QA-7' }, 201);
    }
    if (path.startsWith('/rest/api/2/issue/QA-7')) {
      if (path.endsWith('/attachments')) {
        state.uploads++;
        if (state.failFirstUpload && state.uploads === 1) return json(route, {}, 503);
        return json(route, [{ id: '1' }]);
      }
      return json(route, { key: 'QA-7', fields: { attachment: [], issuelinks: [] } });
    }
    return json(route, { errorMessages: [`mock: beklenmeyen istek ${req.method()} ${path}`] }, 404);
  });
  return state;
}

async function connectAndOpenExport(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Örnek vakayla dene' }).click();
  await page.getByRole('button', { name: 'Ayarlar' }).click();
  await page.getByRole('switch', { name: 'Bulgu ekranında Jira aktarımını göster' }).click();
  await page.locator('#pref-jira-url').fill(JIRA);
  await page.locator('#pref-jira-pat').fill(['e2e', 'session', 'pat'].join('-'));
  await page.getByRole('button', { name: 'Kaydet', exact: true }).click();
  await page.getByRole('button', { name: /Teste dön/i }).click();
  await page.getByRole('button', { name: /Bulgu Kaydı/ }).first().click();
  await page.getByRole('button', { name: /Jira'ya aktar/i }).click();
  await expect(page.getByRole('heading', { name: "Jira'ya aktar" })).toBeVisible();
}

test('Jira oturum anahtarı eksikken doğrulama aynı aktarım ekranına döner', async ({ page }) => {
  const jira = await mockJira(page);
  jira.rejectFirstCreate = false;
  await page.setViewportSize({ width: 320, height: 860 });
  await page.addInitScript((jiraBaseUrl) => {
    localStorage.setItem('qa-copilot:ui-prefs:v1', JSON.stringify({
      showJiraExport: true,
      jiraTarget: 'data-center',
      jiraBaseUrl,
      jiraProjectKey: 'QA',
      jiraIssueType: 'Hata',
    }));
  }, JIRA);

  await page.goto('/');
  await page.getByRole('button', { name: 'Örnek vakayla dene' }).click();
  await page.getByRole('button', { name: /Bulgu Kaydı/ }).first().click();
  await page.getByRole('button', { name: "Jira'ya aktar" }).click();
  await page.getByLabel('Kayıt başlığı', { exact: true }).fill('Kupon uygulanmıyor');

  const connect = page.getByRole('button', { name: 'Ayarlar’dan bağlan' });
  const exportHeading = page.getByRole('heading', { name: "Jira'ya aktar" });
  const keyInput = page.locator('#pref-jira-pat');
  await connect.click();
  await expect(keyInput).toBeFocused();
  await expect(page.getByLabel('AI sağlayıcı profili')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);

  await page.getByRole('button', { name: 'Aktarıma dön' }).click();
  await expect(exportHeading).toBeFocused();
  await connect.click();
  const candidate = ['e2e', 'session', 'value'].join('-');
  await keyInput.fill(candidate);
  await page.getByRole('button', { name: 'Bağlantıyı test et' }).click();

  await expect(exportHeading).toBeFocused();
  await expect(page.getByLabel('Kayıt başlığı', { exact: true })).toHaveValue('Kupon uygulanmıyor');
  await expect(page.getByRole('combobox', { name: 'Jira projesi' })).toHaveValue('QA');
  await expect(page.getByLabel('Kayıt tipi')).toHaveValue('Hata');
  expect(jira.created).toEqual([]);
  expect(jira.uploads).toBe(0);
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain(candidate);
});

for (const vp of [
  { name: '420px', width: 420, height: 860 },
  { name: '1280px', width: 1280, height: 860 },
]) {
  test.describe(`Jira aktarımı (sahte Jira DC) — ${vp.name}`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test('proje ve tip Jira’dan gelir; yalnızca Jira’nın zorunlu alanı istenir; 400 okunur; kayıt oluşur', async ({ page }) => {
      const jira = await mockJira(page);
      await connectAndOpenExport(page);

      await page.getByRole('button', { name: 'Bulguya dön' }).click();
      await page.getByRole('button', { name: 'Adımları düzenle' }).click();
      const editor = page.getByRole('dialog', { name: 'Ön koşulları ve adımları düzenle' });
      await editor.getByLabel('Ön koşullar').fill('Oturum tester@example.test hesabıyla açık.');
      await editor.getByLabel('Yeniden üretme adımları').fill('Sepeti aç.\nKuponu uygula.\nÖdemeyi onayla.');
      await editor.getByRole('button', { name: 'Adımları kaydet' }).click();
      await page.getByRole('button', { name: "Jira'ya aktar" }).click();

      // Örnek proje yok; Jira'daki projeler listelenir
      const project = page.getByLabel('Jira projesi');
      await expect(project).toHaveValue('');
      await expect(page.getByText('Erişebildiğin 2 projeden birini seç.')).toBeVisible();
      await expect(page.getByText(/PAY|Ödeme Sistemleri/)).toHaveCount(0);

      // Öneri listesi açılıp kapandıktan sonra kutunun sağında tek ok kalır (v0.3.15'te datalist ikinci ok çiziyordu)
      await project.fill('kal');
      await expect(page.getByRole('listbox', { name: 'Eşleşen Jira projeleri' })).toBeVisible();
      await project.press('Escape');
      await expect(page.getByRole('listbox', { name: 'Eşleşen Jira projeleri' })).toHaveCount(0);
      // Chrome'un kendi oku yalnızca list/datalist bağlı kutuda çizilir; bizim ok iki gradyan katmanıdır
      const arrows = await project.evaluate((el) => ({
        nativeList: el.hasAttribute('list') || document.querySelectorAll('datalist').length > 0,
        chevronLayers: (getComputedStyle(el).backgroundImage.match(/linear-gradient/g) ?? []).length,
      }));
      expect(arrows, 'proje kutusunda yalnızca bizim tek okumuz').toEqual({ nativeList: false, chevronLayers: 2 });

      await project.fill('QA');
      await expect(page.locator('#jira-project-hint')).toHaveText('Kalite Ekibi');
      const type = page.getByRole('combobox', { name: 'Kayıt tipi' });
      await expect(type).toHaveValue('Hata');
      await expect(type.locator('option')).toHaveText(['Görev', 'Hata']);
      await expect(page.getByText('Jira 1 alanın doldurulmasını istiyor.')).toBeVisible();

      // Düzen: taşma yok, proje ve tip aynı satırda ise aynı hizada (geniş ekran)
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow).toBeLessThanOrEqual(0);
      const [pb, tb] = [await project.boundingBox(), await type.boundingBox()];
      if (pb && tb && Math.abs(pb.y - tb.y) < pb.height) {
        expect(Math.abs(pb.height - tb.height), 'proje ve tip kutusu aynı yükseklikte').toBeLessThanOrEqual(1);
      }
      // Giriş geçişleri (160 ms solma) bitmeden axe ara opaklıktaki rengi kontrast ihlali sanar (ui-quality.spec.ts ile aynı kural)
      await page.evaluate(() =>
        Promise.all(
          document
            .getAnimations()
            .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity)
            .map((a) => a.finished.catch(() => undefined)),
        ),
      );
      const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      expect(axe.violations, JSON.stringify(axe.violations, null, 2)).toEqual([]);

      // Jira'nın zorunlu alanı boşken gönderim durur
      const send = page.locator('.qc-footer').getByRole('button', { name: /Jira kaydı oluştur/ });
      await send.click();
      await expect(page.getByText('Jira bu alanı zorunlu tutuyor.')).toBeVisible();
      expect(jira.created).toHaveLength(0);

      // Jira reddederse alan adı ve Jira'nın gerekçesi yazılır, "HTTP 400" yazmaz
      await page.getByLabel(/Sorumlu Ekip/).fill('Takım Z');
      await send.click();
      await expect(
        page.locator('.qc-inline-alert').getByText('Jira kaydı kabul etmedi. Sorumlu Ekip (customfield_7): Bu ekip adı tanımlı değil.'),
      ).toBeVisible();
      await expect(page.getByText(/HTTP 400/)).toHaveCount(0);

      // Düzeltip yeniden gönder: kayıt oluşur; yalnızca Jira'nın tanıdığı alanlar gider
      await page.getByLabel(/Sorumlu Ekip/).fill('Takım A');
      await send.click();
      await expect(page.getByText('QA-7 Jira kaydı oluşturuldu.')).toBeVisible();
      const fields = jira.created[0]!['fields'] as Record<string, unknown>;
      expect(fields['project']).toEqual({ key: 'QA' });
      expect(fields['issuetype']).toEqual({ name: 'Hata' });
      expect(fields['customfield_7']).toBe('Takım A');
      expect(fields['description']).toContain('Oturum \\[REDACTED:EMAIL_1\\] hesabıyla açık.');
      expect(fields['description']).toContain('# Sepeti aç.\n# Kuponu uygula.\n# Ödemeyi onayla.');
      expect(fields['description']).not.toContain('tester@example.test');
      const known = new Set(['project', 'issuetype', 'summary', 'description', 'customfield_7', 'priority', 'labels']);
      expect(Object.keys(fields).filter((k) => !known.has(k)), 'Jira şemasında olmayan alan gönderildi').toEqual([]);
    });
  });
}

test('Jira kısmi aktarımı Ayarlar’dan döndükten sonra yalnız başarısız eki tekrar yükler', async ({ page }) => {
  const jira = await mockJira(page);
  jira.rejectFirstCreate = false;
  jira.failFirstUpload = true;
  await connectAndOpenExport(page);
  await page.getByLabel('Jira projesi').fill('QA');
  await page.getByLabel(/Sorumlu Ekip/).fill('Örnek ekip');
  await page.getByRole('button', { name: 'Jira kaydı oluştur' }).click();
  await expect(page.locator('.qc-safe-summary')).toContainText('bazı ek veya bağlantılar tamamlanamadı');
  const firstUploads = jira.uploads;

  await page.getByRole('button', { name: 'Ayarlar', exact: true }).click();
  await page.getByRole('button', { name: /Teste dön/i }).click();
  await page.getByRole('button', { name: 'Eksik ekleri tekrar dene' }).click();
  await expect(page.getByText('QA-7 Jira kaydı oluşturuldu.')).toBeVisible();
  expect(jira.created).toHaveLength(1);
  expect(jira.uploads - firstUploads).toBe(1);
});

test('Jira belirsiz aktarımı bulguya dönüp yeniden açınca doğrulama bekler', async ({ page }) => {
  const jira = await mockJira(page);
  jira.ambiguousCreate = true;
  await connectAndOpenExport(page);
  await page.getByLabel('Jira projesi').fill('QA');
  await page.getByLabel(/Sorumlu Ekip/).fill('Örnek ekip');
  await page.getByRole('button', { name: 'Jira kaydı oluştur' }).click();
  await expect(page.getByRole('button', { name: /Kontrol ettim, forma dön/ })).toBeVisible();
  await page.getByRole('button', { name: 'Bulguya dön', exact: true }).click();
  await page.getByRole('button', { name: /Jira'ya aktar/i }).click();
  const confirm = page.getByRole('button', { name: /Kontrol ettim, forma dön/ });
  for (const theme of ['light', 'dark']) {
    await page.evaluate((value) => document.documentElement.setAttribute('data-theme', value), theme);
    for (const width of [320, 360, 420, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await expect(confirm).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }
  }
  expect(jira.uploads).toBe(0);
});
