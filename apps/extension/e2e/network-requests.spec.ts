import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { launchExtension } from './launch.js';

test('gerçek eklenti: hatasız çağrılar tek tek seçilir ve önceki sekme kanıtı kayda karışmaz', async ({}, testInfo) => {
  // İki tema ve üç genişlikteki erişilebilirlik taramaları yoğun CI koşusunda uzayabilir.
  test.setTimeout(60_000);
  const directory = mkdtempSync(join(tmpdir(), 'qc-network-requests-'));
  const extensionPath = join(directory, 'extension');
  let context: BrowserContext | undefined;
  try {
    cpSync(resolve(import.meta.dirname, '../dist'), extensionPath, { recursive: true });
    const manifestPath = join(extensionPath, 'manifest.json');
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as { optional_host_permissions: string[] };
    const testPermission = 'http://127.0.0.1/*';
    // Yerel test sitesi için verilmiş izni temsil eder; dağıtım manifestine dokunulmaz.
    writeFileSync(manifestPath, JSON.stringify({
      ...manifest,
      host_permissions: [testPermission],
      optional_host_permissions: manifest.optional_host_permissions.filter((entry) => entry !== testPermission),
    }));

    context = await launchExtension(join(directory, 'profile'), {
      channel: 'chromium',
      headless: true,
      args: ['--disable-extensions-except=' + extensionPath, '--load-extension=' + extensionPath],
    });
    await context.route('http://127.0.0.1/**', (route) => {
      const pathname = new URL(route.request().url()).pathname;
      if (pathname.startsWith('/api/')) {
        return route.fulfill({ status: pathname === '/api/stock' ? 201 : 200, json: { available: false } });
      }
      return route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<!doctype html><title>Dinamik başlık</title><main data-qa-context="Stok-Akışı"><h1>Örnek stok ekranı</h1></main>' });
    });
    const worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker');
    const panel = await context.newPage();
    await panel.setViewportSize({ width: 320, height: 780 });
    await panel.goto('chrome-extension://' + new URL(worker.url()).host + '/sidepanel.html');
    const rpc = (message: string) => panel.evaluate((type) => chrome.runtime.sendMessage({ type }), message);
    const openRecordedTab = async (suffix: string): Promise<Page> => {
      const page = await context!.newPage();
      await page.goto('http://127.0.0.1/' + suffix);
      await page.bringToFront();
      expect(await rpc('START_SESSION')).toMatchObject({ recording: true, tabUrl: page.url() });
      return page;
    };

    const first = await openRecordedTab('first');
    await panel.getByRole('button', { name: 'Kaydı durdur' }).click();
    await expect(panel.getByRole('button', { name: 'Kaydı başlat', exact: true })).toBeVisible();
    const active = await openRecordedTab('stock');
    await expect(active.locator('main')).toHaveAttribute('data-qa-context', 'Stok-Akışı');

    await first.bringToFront();
    await first.evaluate(async () => {
      console.error('Önceki sekme hatası');
      await fetch('/api/old-tab');
    });
    await active.bringToFront();
    const statuses = await active.evaluate(async () => {
      const fetchStatus = fetch('/api/orders/kisi%40example.test?context=discarded').then((response) => response.status);
      const request = new XMLHttpRequest();
      const send = (method: string, url: string) => new Promise<number>((done) => {
        request.open(method, url);
        request.addEventListener('loadend', () => done(request.status), { once: true });
        request.send();
      });
      const updated = await send('POST', '/api/stock');
      const refreshed = await send('GET', '/api/inventory');
      return [await fetchStatus, updated, refreshed];
    });
    expect(statuses).toEqual([200, 201, 200]);
    await expect.poll(() => rpc('GET_SESSION_STATE')).toMatchObject({
      stepsCount: 0, errorsCount: 0, networkRequestsCount: 3,
    });

    await panel.bringToFront();
    await panel.getByRole('button', { name: 'Kaydı durdur' }).click();
    await expect.poll(async () => (await rpc('GET_PENDING_BUNDLE'))?.bundle?.environment?.moduleName)
      .toBe('Stok Akışı');
    await expect(panel.getByRole('checkbox', { name: 'Ağ & konsol hataları' })).toBeDisabled();
    await panel.getByRole('button', { name: 'Ağ isteklerini incele' }).click();
    const list = panel.getByRole('list', { name: 'Ağ istekleri', exact: true });
    const order = list.getByRole('checkbox', { name: /GET.*\/api\/orders/ });
    const stock = list.getByRole('checkbox', { name: /POST.*\/api\/stock/ });
    await expect(order).not.toBeChecked();
    await expect(stock).not.toBeChecked();
    await expect(list.getByRole('checkbox')).toHaveCount(3);
    await expect(list).toContainText('[REDACTED:EMAIL_1]');
    await expect(list).not.toContainText(/kisi(?:@|%40)example\.test|discarded|old-tab/);
    await order.focus();
    await order.press('Space');
    await expect(order).toBeChecked();
    await expect.poll(async () => (await rpc('GET_PENDING_BUNDLE')).review?.selected.networkRequestIds?.length)
      .toBe(1);

    await expect(panel.getByRole('status').filter({ hasText: 'Kayıt durduruldu; kanıtlar incelemeye hazır' })).toHaveCount(0);
    const requestSection = panel.locator('.qc-list-row').filter({ has: list });
    await test.step('Ağ isteklerinin yerleşimi ve erişilebilirliği', async () => {
      for (const theme of ['light', 'dark']) {
        await panel.evaluate((theme) => document.documentElement.setAttribute('data-theme', theme), theme);
        for (const width of [320, 420, 1280]) {
          await panel.setViewportSize({ width, height: 780 });
          expect(await list.evaluate((element) => element.scrollWidth)).toBeLessThanOrEqual((await list.boundingBox())!.width + 1);
          expect(await panel.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
          const result = await new AxeBuilder({ page: panel }).include('.qc-request-list').withTags(['wcag2a', 'wcag2aa']).analyze();
          expect(result.violations, theme + ' ' + width + ' px').toEqual([]);
        }
        await panel.setViewportSize({ width: 320, height: 780 });
        await requestSection.scrollIntoViewIfNeeded();
        await testInfo.attach('320px ağ istekleri ' + theme, { body: await requestSection.screenshot(), contentType: 'image/png' });
      }
    });

    await panel.reload();
    await panel.getByRole('button', { name: 'Ağ isteklerini incele' }).click();
    await expect(order).toBeChecked();
    await expect(stock).not.toBeChecked();
    await panel.getByRole('contentinfo').getByRole('button', { name: 'Kontrol Et' }).click();
    await panel.getByRole('button', { name: 'Bulgu kaydını hazırla' }).click();
    await panel.getByRole('button', { name: /^Biçim ve yazım tonu/, expanded: false }).click();
    await panel.getByRole('group', { name: 'Kopyalama biçimi' }).getByRole('button', { name: 'JSON', exact: true }).click();
    await panel.getByRole('button', { name: 'Kopyalanacak metni göster' }).click();
    const report = JSON.parse(await panel.getByRole('region', { name: 'Kopyalanacak metin' }).locator('pre').innerText());
    expect(report.networkRequests).toEqual([expect.objectContaining({ method: 'GET', status: 200 })]);
    expect(report.networkRequests[0].url).toContain('/api/orders/[REDACTED:EMAIL_1]');
    expect(report.evidenceRefs).toContain(report.networkRequests[0].id);
  } finally {
    await context?.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
