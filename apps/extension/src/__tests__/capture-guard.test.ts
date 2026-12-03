import { describe, expect, it } from 'vitest';
import { isSensitiveInput, pushRingItem } from '../capture-guard.js';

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
