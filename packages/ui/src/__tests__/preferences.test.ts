import { describe, expect, it } from 'vitest';
import { DEFAULT_UI_PREFERENCES, sanitizePreferences } from '../host-bridge.js';

describe('sanitizePreferences — saklanan tercihler çalışma zamanında doğrulanır', () => {
  it('varsayılanlar: ilk açılışta Jira aktarımı kapalıdır (araç-bağımsız başlangıç)', () => {
    expect(DEFAULT_UI_PREFERENCES.showJiraExport).toBe(false);
  });

  it('pozitif: geçerli alanlar korunur, eksikler varsayılanla tamamlanır', () => {
    const out = sanitizePreferences({
      theme: 'dark',
      enableTckn: false,
      showJiraExport: true,
      jiraBaseUrl: 'https://jira.corp',
    });
    expect(out.theme).toBe('dark');
    expect(out.enableTckn).toBe(false);
    expect(out.showJiraExport).toBe(true);
    expect(out.jiraBaseUrl).toBe('https://jira.corp');
    expect(out.outputFormat).toBe(DEFAULT_UI_PREFERENCES.outputFormat);
  });

  it('negatif: yanlış türdeki ve enum dışı değerler yok sayılır (alan bazında)', () => {
    const out = sanitizePreferences({
      theme: 'neon',
      outputFormat: 5,
      jiraTarget: 'mainframe',
      llmProvider: 'bilinmeyen-saglayici',
      enableIban: 'false',
      showJiraExport: true, // geçerli (varsayılan dışı): korunmalı
    });
    expect(out.theme).toBe(DEFAULT_UI_PREFERENCES.theme);
    expect(out.outputFormat).toBe(DEFAULT_UI_PREFERENCES.outputFormat);
    expect(out.jiraTarget).toBe(DEFAULT_UI_PREFERENCES.jiraTarget);
    expect(out.llmProvider).toBe(DEFAULT_UI_PREFERENCES.llmProvider);
    expect(out.enableIban).toBe(DEFAULT_UI_PREFERENCES.enableIban);
    expect(out.showJiraExport).toBe(true);
  });

  it('negatif: bilinmeyen anahtarlar atılır, aşırı uzun metin reddedilir', () => {
    const out = sanitizePreferences({ evil: '<script>', jiraBaseUrl: 'x'.repeat(5000) }) as unknown as Record<string, unknown>;
    expect('evil' in out).toBe(false);
    expect(out.jiraBaseUrl).toBe(DEFAULT_UI_PREFERENCES.jiraBaseUrl);
  });

  it('negatif: null, dizi, metin gibi geçersiz kökler varsayılanı döndürür ve varsayılan nesneyi paylaşmaz', () => {
    for (const raw of [null, undefined, [], 'x', 42]) {
      const out = sanitizePreferences(raw);
      expect(out).toEqual(DEFAULT_UI_PREFERENCES);
      expect(out).not.toBe(DEFAULT_UI_PREFERENCES);
    }
  });
});
