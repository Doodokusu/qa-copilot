import { afterEach, describe, expect, it, vi } from 'vitest';
import { captureShortcutLabel, isMacPlatform } from '../platform.js';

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
