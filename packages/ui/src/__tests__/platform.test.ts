import { afterEach, describe, expect, it, vi } from 'vitest';
import { captureShortcutLabel, isMacPlatform, panelBrowserEnvironment } from '../platform.js';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('platforma duyarlı kısayol', () => {
  it('Mac platformunda ⌥⇧B yazar ve Mac olarak tanır', () => {
    vi.stubGlobal('navigator', { platform: 'MacIntel', userAgent: '' });
    expect(isMacPlatform()).toBe(true);
    expect(captureShortcutLabel()).toBe('⌥⇧B');
  });

  it('Windows/Linux platformunda Alt+Shift+B yazar', () => {
    vi.stubGlobal('navigator', { platform: 'Win32', userAgent: 'Windows NT' });
    expect(isMacPlatform()).toBe(false);
    expect(captureShortcutLabel()).toBe('Alt+Shift+B');
  });

  it('platform boşsa kullanıcı aracısına bakar (iPad dahil Apple aygıtları)', () => {
    vi.stubGlobal('navigator', { platform: '', userAgent: 'Mozilla/5.0 (iPad; CPU OS 17_0)' });
    expect(isMacPlatform()).toBe(true);
  });

  it('navigator yoksa güvenli varsayılan (Alt+Shift+B)', () => {
    vi.stubGlobal('navigator', undefined);
    expect(isMacPlatform()).toBe(false);
    expect(captureShortcutLabel()).toBe('Alt+Shift+B');
  });
});

describe('panelBrowserEnvironment: web panelinde kanıt paketine yazılan ortam', () => {
  it('kullanıcı aracısının ham ilk 48 karakteri değil, "Chrome 131" ve işletim sistemi', () => {
    vi.stubGlobal('navigator', {
      platform: 'Win32',
      userAgent:
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      userAgentData: { brands: [{ brand: 'Google Chrome', version: '131' }], platform: 'Windows' },
    });
    expect(panelBrowserEnvironment()).toEqual({ browser: 'Chrome 131', os: 'Windows 10/11' });
  });

  it('navigator yoksa ya da tanınmazsa boş (uydurmaz)', () => {
    vi.stubGlobal('navigator', undefined);
    expect(panelBrowserEnvironment()).toEqual({});
  });
});
