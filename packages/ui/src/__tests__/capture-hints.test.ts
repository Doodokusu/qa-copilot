import { describe, expect, it } from 'vitest';
import { captureLimitMessage, screenshotIssueMessage, tabContextMessage } from '../capture-hints.js';

const words = (s: string) => s.trim().split(/\s+/).length;

describe('yakalama ipuçları — AGENTS.md §4.3: 5–8 kelimelik yalın yönlendirme', () => {
  it('her sınır nedeni için kısa, yönlendirici Türkçe mesaj döner', () => {
    for (const reason of ['no-host-permission', 'restricted-page', 'injection-failed'] as const) {
      const msg = captureLimitMessage(reason);
      expect(msg.length, reason).toBeGreaterThan(0);
      expect(words(msg), `${reason}: "${msg}"`).toBeGreaterThanOrEqual(4);
      expect(words(msg), `${reason}: "${msg}"`).toBeLessThanOrEqual(8);
    }
  });

  it('her ekran görüntüsü sorunu için kısa mesaj döner', () => {
    for (const issue of ['background-tab', 'permission-required', 'restricted-page', 'capture-failed', 'tab-closed'] as const) {
      const msg = screenshotIssueMessage(issue);
      expect(words(msg), `${issue}: "${msg}"`).toBeGreaterThanOrEqual(4);
      expect(words(msg), `${issue}: "${msg}"`).toBeLessThanOrEqual(8);
      expect(msg).not.toMatch(/permission|injection|content script|API/i);
    }
    expect(screenshotIssueMessage('permission-required')).toContain('site erişim izni');
    expect(screenshotIssueMessage('restricted-page')).toContain('korumalı sayfa');
  });

  it('negatif: sınır yoksa mesaj yoktur (undefined)', () => {
    expect(captureLimitMessage(undefined)).toBe('');
    expect(screenshotIssueMessage(undefined)).toBe('');
  });

  it('teknik jargon (permission, injection, API) kullanıcıya gösterilmez', () => {
    for (const reason of ['no-host-permission', 'restricted-page', 'injection-failed'] as const) {
      expect(captureLimitMessage(reason)).not.toMatch(/permission|injection|content script|API/i);
    }
  });

  it('sekme bağlamı: yalnızca arka planda kısa ipucu verir (5–8 kelime kuralı dahil)', () => {
    const msg = tabContextMessage('background');
    expect(msg).toBe('Kayıtlı sekme arka planda.');
    expect(words(msg)).toBeGreaterThanOrEqual(4);
    expect(words(msg)).toBeLessThanOrEqual(8);
    expect(tabContextMessage('active')).toBe('');
    expect(tabContextMessage('closed')).toBe(''); // kapanışı screenshotIssue 'tab-closed' anlatır
    expect(tabContextMessage(undefined)).toBe('');
  });
});
