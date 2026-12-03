import { describe, expect, it } from 'vitest';
import { classifyCaptureLimit, shouldRequestHostPermission } from '../capture-guard.js';

describe('classifyCaptureLimit — kayıt neden sınırlı?', () => {
  it('enjeksiyon başarılıysa sınır yoktur', () => {
    expect(classifyCaptureLimit({ url: 'https://a.test/x', hasHostPermission: true, injected: true })).toBeUndefined();
    expect(classifyCaptureLimit({ url: undefined, hasHostPermission: false, injected: true })).toBeUndefined();
  });

  it('kısıtlı sayfalar (chrome://, eklenti, about:, edge://, file:) izinden bağımsız "restricted-page"', () => {
    for (const url of ['chrome://extensions', 'chrome-extension://abc/sidepanel.html', 'about:blank', 'edge://settings', 'file:///tmp/a.html']) {
      expect(classifyCaptureLimit({ url, hasHostPermission: true, injected: false }), url).toBe('restricted-page');
      expect(classifyCaptureLimit({ url, hasHostPermission: false, injected: false }), url).toBe('restricted-page');
    }
  });

  it('http(s) sayfada izin yoksa "no-host-permission"; izin varsa "injection-failed"', () => {
    expect(classifyCaptureLimit({ url: 'https://a.test/x', hasHostPermission: false, injected: false })).toBe('no-host-permission');
    expect(classifyCaptureLimit({ url: 'https://a.test/x', hasHostPermission: true, injected: false })).toBe('injection-failed');
  });

  it('URL görünmüyorsa (activeTab yok) izne göre karar verir', () => {
    expect(classifyCaptureLimit({ url: undefined, hasHostPermission: false, injected: false })).toBe('no-host-permission');
    expect(classifyCaptureLimit({ url: undefined, hasHostPermission: true, injected: false })).toBe('injection-failed');
  });
});

describe('shouldRequestHostPermission — izin penceresi gereksiz açılmasın', () => {
  it('http(s) veya bilinmeyen URL için izin istenir', () => {
    expect(shouldRequestHostPermission('https://a.test')).toBe(true);
    expect(shouldRequestHostPermission('http://localhost:3000/x')).toBe(true);
    expect(shouldRequestHostPermission(undefined)).toBe(true);
  });
  it('kısıtlı sayfada (izin verilse de enjeksiyon yapılamaz) istenmez', () => {
    expect(shouldRequestHostPermission('chrome://extensions')).toBe(false);
    expect(shouldRequestHostPermission('chrome-extension://abc/sidepanel.html')).toBe(false);
    expect(shouldRequestHostPermission('about:blank')).toBe(false);
  });
});
