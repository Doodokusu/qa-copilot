import { describe, expect, it } from 'vitest';
import {
  classifyScreenshotError,
  isSensitiveInput,
  permissionCheckPattern,
  pushRingItem,
  SCREENSHOT_PERMISSION_ORIGINS,
  toChromeOriginPattern,
} from '../capture-guard.js';

describe('@qa-copilot/extension — Kayıt Anı Hassas Alan Blokajı (Pozitif + Negatif)', () => {
  it('password, cc-*, one-time-code, cvv, otp, pin, tckn, iban ve data-sensitive alanlarını kesinlikle bloklar', () => {
    expect(isSensitiveInput({ type: 'password' })).toBe(true);
    expect(isSensitiveInput({ type: 'text', autocomplete: 'cc-number' })).toBe(true);
    expect(isSensitiveInput({ type: 'text', autocomplete: 'one-time-code' })).toBe(true);
    expect(isSensitiveInput({ type: 'text', name: 'cardCvv' })).toBe(true);
    expect(isSensitiveInput({ type: 'text', id: 'sms_otp_code' })).toBe(true);
    expect(isSensitiveInput({ type: 'text', placeholder: 'PIN kodunuz' })).toBe(true);
    expect(isSensitiveInput({ type: 'text', ariaLabel: 'Şifre Tekrar' })).toBe(true);
    expect(isSensitiveInput({ type: 'text', name: 'customerTckn' })).toBe(true);
    expect(isSensitiveInput({ type: 'text', id: 'ibanInput' })).toBe(true);
    expect(isSensitiveInput({ type: 'text', dataSensitive: true })).toBe(true);
  });

  it('kupon kodu, arama, adres ve not gibi masum alanları yanlışlıkla bloklamaz', () => {
    expect(isSensitiveInput({ type: 'text', name: 'couponCode', placeholder: 'Kupon kodu girin' })).toBe(false);
    expect(isSensitiveInput({ type: 'search', id: 'header-search' })).toBe(false);
    expect(isSensitiveInput({ type: 'text', name: 'orderNote' })).toBe(false);
    expect(isSensitiveInput({ type: 'text', name: 'city' })).toBe(false);
  });
});

describe('@qa-copilot/extension — Halka Tampon (Ring Buffer)', () => {
  it('üst sınır aşıldığında en eski öğeleri düşürür ve orijinal diziyi değiştirmez', () => {
    const initial = [1, 2, 3];
    const next = pushRingItem(initial, 4, 3);

    expect(initial).toEqual([1, 2, 3]);
    expect(next).toEqual([2, 3, 4]);
  });

  it('50 adımlık sınırda yalnızca son 50 adımı tutar', () => {
    let steps: number[] = [];
    for (let i = 1; i <= 65; i++) {
      steps = pushRingItem(steps, i, 50);
    }
    expect(steps).toHaveLength(50);
    expect(steps[0]).toBe(16);
    expect(steps[49]).toBe(65);
  });
});

describe('@qa-copilot/extension — toChromeOriginPattern (portsuz MV3 eşleşme deseni)', () => {
  it('port numarasını düşürerek geçerli Chrome MV3 deseni üretir', () => {
    expect(toChromeOriginPattern('http://localhost:11434/v1')).toBe('http://localhost/*');
    expect(toChromeOriginPattern('http://127.0.0.1:1234/v1')).toBe('http://127.0.0.1/*');
    expect(toChromeOriginPattern('https://jira.kurum.internal:8443/rest/api/2')).toBe(
      'https://jira.kurum.internal/*',
    );
  });

  it('uzak düz http, kimlik bilgisi içeren URL ve IPv6 literali için null döner', () => {
    expect(toChromeOriginPattern('http://llm.example.test/v1')).toBeNull();
    expect(toChromeOriginPattern('http://localhost.evil.test/v1')).toBeNull();
    expect(toChromeOriginPattern('https://user:pass@llm.example.test/v1')).toBeNull();
    expect(toChromeOriginPattern('http://[::1]:8080/v1')).toBeNull();
    expect(toChromeOriginPattern('not-a-url')).toBeNull();
  });
});

describe('@qa-copilot/extension — classifyScreenshotError (izin vs korumalı sayfa vs genel hata)', () => {
  const ACTIVE_TAB_ERR = new Error("Either the '<all_urls>' or 'activeTab' permission is required.");

  it('ekran görüntüsü izni <all_urls> desenidir (tek site izni captureVisibleTab için yetmez)', () => {
    expect(SCREENSHOT_PERMISSION_ORIGINS).toEqual(['<all_urls>']);
  });

  it('<all_urls> yokken activeTab/izin hatası permission-required olur', () => {
    expect(classifyScreenshotError(ACTIVE_TAB_ERR, 'https://staging.example.test/checkout', false)).toBe(
      'permission-required',
    );
    expect(classifyScreenshotError(ACTIVE_TAB_ERR, 'http://intranet.local/odeme', undefined)).toBe('permission-required');
  });

  it('negatif (döngü bekçisi): <all_urls> verilmişken aynı hata tekrar "izin ver" önermez', () => {
    expect(classifyScreenshotError(ACTIVE_TAB_ERR, 'https://staging.example.test/checkout', true)).toBe('capture-failed');
  });

  it('negatif: izin dışı bilinmeyen hata izin eksikliği sayılmaz (activeTab ile çalışan kullanıcıda bile)', () => {
    expect(classifyScreenshotError(new Error('Window is minimized'), 'https://staging.example.test/checkout', false)).toBe(
      'capture-failed',
    );
    expect(classifyScreenshotError(undefined, 'https://staging.example.test/checkout', false)).toBe('capture-failed');
  });

  it('korumalı URL ve Web Store hatalarını restricted-page olarak sınıflar (izin hatası değildir)', () => {
    expect(
      classifyScreenshotError(new Error('Cannot access contents of url "chrome://settings"'), 'chrome://settings', false),
    ).toBe('restricted-page');
    expect(
      classifyScreenshotError(
        new Error('The extensions gallery cannot be scripted.'),
        'https://chromewebstore.google.com/detail/abc',
        false,
      ),
    ).toBe('restricted-page');
  });
});

describe('@qa-copilot/extension — permissionCheckPattern (izin denetimi URL\'nin kendi kaynağını sorar)', () => {
  it('https ve düz http kurum adresi için kendi portsuz desenini üretir', () => {
    expect(permissionCheckPattern('https://staging.example.test:8443/a?b=1')).toBe('https://staging.example.test/*');
    expect(permissionCheckPattern('http://intranet.local:8080/odeme')).toBe('http://intranet.local/*');
  });

  it('negatif: kimlik bilgili, IPv6 ve http(s) dışı adreslerde desen üretmez', () => {
    expect(permissionCheckPattern('https://user:pass@example.test/')).toBeNull();
    expect(permissionCheckPattern('http://[::1]/')).toBeNull();
    expect(permissionCheckPattern('chrome://settings')).toBeNull();
    expect(permissionCheckPattern('not-a-url')).toBeNull();
  });
});
