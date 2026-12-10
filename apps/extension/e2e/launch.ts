import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, expect, type BrowserContext, type Page } from '@playwright/test';

type LaunchOptions = NonNullable<Parameters<typeof chromium.launchPersistentContext>[1]>;
type DeveloperPrivate = {
  updateProfileConfiguration(config: { inDeveloperMode: boolean }): Promise<void>;
  updateExtensionConfiguration(config: { extensionId: string; errorCollection: boolean }): Promise<void>;
  getExtensionInfo(id: string): Promise<{ runtimeErrors: Array<{ source: string; message: string }> }>;
  deleteExtensionErrors(config: { extensionId: string }): Promise<void>;
};

const guarded = new WeakMap<BrowserContext, { extensionId: string; panelErrors: string[] }>();

async function withExtensionsPage<T>(context: BrowserContext, run: (page: Page) => Promise<T>): Promise<T> {
  const page = await context.newPage();
  try {
    await page.goto('chrome://extensions');
    return await run(page);
  } finally {
    await page.close();
  }
}

/**
 * Eklentiyi yükler ve hata korumasını açar: geliştirici modu ve hata toplama açılır, eklenti sayfalarının
 * (yan panel) konsol hataları izlenir. Bağlam kapanırken chrome://extensions > Hatalar listesi ve panel konsolu
 * boş değilse test başarısız olur. "Errors" bulgusu (sitenin hataları eklentiye yazılıyordu) böyle yakalanır.
 */
export async function launchExtension(userDataDir: string, options: LaunchOptions): Promise<BrowserContext> {
  const profile = userDataDir || mkdtempSync(join(tmpdir(), 'qa-copilot-ext-'));
  mkdirSync(join(profile, 'Default'), { recursive: true });
  writeFileSync(join(profile, 'Default', 'Preferences'), JSON.stringify({ extensions: { ui: { developer_mode: true } } }));
  const context = await chromium.launchPersistentContext(profile, options);
  const worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker');
  const extensionId = new URL(worker.url()).host;
  await withExtensionsPage(context, (page) => page.evaluate(async (id) => {
    const api = (chrome as unknown as { developerPrivate: DeveloperPrivate }).developerPrivate;
    await api.updateProfileConfiguration({ inDeveloperMode: true });
    await api.updateExtensionConfiguration({ extensionId: id, errorCollection: true });
  }, extensionId));

  const state = { extensionId, panelErrors: [] as string[] };
  guarded.set(context, state);
  const watch = (page: Page) => {
    const own = () => page.url().startsWith(`chrome-extension://${extensionId}/`);
    page.on('console', (message) => {
      if (message.type() === 'error' && own()) state.panelErrors.push(`panel konsolu: ${message.text()}`);
    });
    page.on('pageerror', (error) => { if (own()) state.panelErrors.push(`panel hatası: ${String(error)}`); });
  };
  context.pages().forEach(watch);
  context.on('page', watch);

  const close = context.close.bind(context);
  context.close = async (...args: Parameters<typeof close>) => {
    if (guarded.has(context)) {
      guarded.delete(context);
      const errors = await readExtensionErrors(context, extensionId).catch((error: unknown) => [`hata listesi okunamadı: ${String(error)}`]);
      expect.soft([...errors, ...state.panelErrors], 'eklentinin Hatalar listesi ve panel konsolu boş kalmalı').toEqual([]);
    }
    return close(...args);
  };
  return context;
}

function readExtensionErrors(context: BrowserContext, extensionId: string): Promise<string[]> {
  return withExtensionsPage(context, (page) => page.evaluate((id) => (chrome as unknown as { developerPrivate: DeveloperPrivate })
    .developerPrivate.getExtensionInfo(id)
    .then((info) => info.runtimeErrors.map((error) => `${error.source.replace(/^chrome-extension:\/\/[a-z]+/, '')} ${error.message}`)), extensionId));
}

/** Testin bilerek ürettiği eklenti hatalarını okur ve listeden siler (korumaya takılmasın). */
export async function takeExtensionErrors(context: BrowserContext): Promise<string[]> {
  const state = guarded.get(context);
  if (!state) throw new Error('Bağlam launchExtension ile açılmadı.');
  const errors = await readExtensionErrors(context, state.extensionId);
  await withExtensionsPage(context, (page) => page.evaluate((id) => (chrome as unknown as { developerPrivate: DeveloperPrivate })
    .developerPrivate.deleteExtensionErrors({ extensionId: id }), state.extensionId));
  return errors;
}
