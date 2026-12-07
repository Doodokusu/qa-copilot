// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { collectDomContext, readInteractionLabel } from '../click-context.js';
import { buildBundleFromSession } from '../capture-guard.js';

describe('collectDomContext — yapısal DOM bağlamı ve PII koruması', () => {
  it('açıkça işaretlenmiş yapısal etiketleri kullanır', () => {
    document.title = 'Kişiye göre değişen başlık';
    document.body.setAttribute('data-qa-context', 'Örnek-Portal');
    document.body.innerHTML = `
      <main data-qa-context="Sipariş-Yönetimi"><h1>Dinamik başlık</h1></main>
      <div role="dialog" data-qa-context="İade-Onayı"><h2>Dinamik diyalog</h2></div>
    `;
    try {
      expect(collectDomContext()).toEqual({ pageTitle: 'Örnek Portal', moduleName: 'Sipariş Yönetimi', dialogTitle: 'İade Onayı' });
    } finally {
      document.body.removeAttribute('data-qa-context');
    }
  });

  it('gizli, düzenlenebilir veya tablo içindeki bağlamı atlar', () => {
    document.body.innerHTML = `
      <div style="display:none"><main data-qa-context="Gizli-Bölüm"></main></div>
      <table><tbody><tr><td><div role="dialog" data-qa-context="Özel-Tablo"></div></td></tr></tbody></table>
      <h1 contenteditable>Elle girilen içerik</h1>
    `;
    expect(collectDomContext()).toEqual({});
  });

  it('etkileşim etiketi gizli ve form alt ağaçlarının metnini toplamaz', () => {
    document.body.innerHTML = `
      <label id="choice">Sipariş <textarea>Form metni</textarea><span hidden>Gizli metin</span>
      <span data-private="true">Özel metin</span><span>seçimi</span></label>
    `;
    expect(readInteractionLabel(document.getElementById('choice')!)).toBe('Sipariş seçimi');
  });

  it('buildBundleFromSession bağlam alanlarını EvidenceBundle environment içine aktarır', () => {
    const bundle = buildBundleFromSession({
      session: {
        steps: [],
        networkErrors: [],
        consoleErrors: [],
        noiseFilteredCount: 0,
        untrackedCount: 0,
        tabUrl: 'https://app.example.com',
      },
      browser: 'Chrome',
      pageTitle: 'Panel',
      moduleName: 'İadeler',
      dialogTitle: 'İade Onay',
      files: [],
      now: new Date('2026-12-07T12:00:00Z'),
      idSuffix: 'abcd',
    });

    expect(bundle.environment.pageTitle).toBe('Panel');
    expect(bundle.environment.moduleName).toBe('İadeler');
    expect(bundle.environment.dialogTitle).toBe('İade Onay');
  });
});
