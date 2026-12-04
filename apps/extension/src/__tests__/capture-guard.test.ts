import { describe, expect, it } from 'vitest';
import { isSensitiveInput, pushRingItem, toChromeOriginPattern } from '../capture-guard.js';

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
