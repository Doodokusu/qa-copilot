import { describe, expect, it } from 'vitest';
import { canScreenshotTab, describeFormTarget, describeNavigationStep, isToggleInput } from '../capture-guard.js';

describe('describeNavigationStep — sayfa gezintisi adımı', () => {
  it('pozitif: yol değişince adım üretir; aynı origin’de yalnızca yol yazılır', () => {
    expect(describeNavigationStep('https://shop.test/cart', 'https://shop.test/checkout')).toBe('Sayfa değişti: /checkout');
  });

  it('pozitif: origin değişince host da yazılır', () => {
    expect(describeNavigationStep('https://shop.test/cart', 'https://pay.test/3ds')).toBe('Sayfa değişti: pay.test/3ds');
  });

  it('negatif: aynı yol (yalnızca sorgu veya #parça değişimi) adım üretmez', () => {
    expect(describeNavigationStep('https://shop.test/s?q=a', 'https://shop.test/s?q=b')).toBeNull();
    expect(describeNavigationStep('https://shop.test/p#a', 'https://shop.test/p#b')).toBeNull();
    expect(describeNavigationStep('https://shop.test/p', 'https://shop.test/p')).toBeNull();
  });

  it('güvenlik: etikete sorgu ve #parça (OAuth token olabilir) ASLA girmez', () => {
    const label = describeNavigationStep('https://a.test/', 'https://a.test/cb?code=SECRET1#access_token=SECRET2')!;
    expect(label).toBe('Sayfa değişti: /cb');
    expect(label).not.toMatch(/SECRET/);
  });

  it('negatif: geçersiz URL’de ve ilk yüklemede (önceki URL yok) güvenli davranır; uzun yol kısaltılır', () => {
    expect(describeNavigationStep('https://a.test/', 'bozuk-url')).toBeNull();
    expect(describeNavigationStep(undefined, 'https://a.test/x')).toBe('Sayfa değişti: /x');
    expect(describeNavigationStep('https://a.test/', `https://a.test/${'p'.repeat(300)}`)!.length).toBeLessThanOrEqual(80);
  });
});

describe('describeFormTarget — form gönderimi adı', () => {
  it('aria-label > name > id > action yolu > "form" önceliği', () => {
    expect(describeFormTarget({ ariaLabel: 'Kupon formu', name: 'x' })).toBe('Kupon formu');
    expect(describeFormTarget({ name: 'coupon' })).toBe('coupon');
    expect(describeFormTarget({ id: 'f1' })).toBe('f1');
    expect(describeFormTarget({ action: 'https://shop.test/api/coupon?token=SECRET' })).toBe('/api/coupon');
    expect(describeFormTarget({})).toBe('form');
  });
});

describe('isToggleInput — checkbox/radio çifte kaydı önleme', () => {
  it('checkbox ve radio click ile zaten kaydedilir; metin alanları değil', () => {
    expect(isToggleInput('checkbox')).toBe(true);
    expect(isToggleInput('RADIO')).toBe(true);
    expect(isToggleInput('text')).toBe(false);
    expect(isToggleInput(undefined)).toBe(false);
  });
});

describe('canScreenshotTab — yanlış sekmenin görüntüsü alınmaz', () => {
  it('pozitif: kaydedilen/seçilen sekme aktifse ekran görüntüsü alınabilir', () => {
    expect(canScreenshotTab({ id: 7, windowId: 1, active: true })).toBe(true);
  });
  it('negatif: sekme arka planda ise (captureVisibleTab başka sekmeyi çekerdi) veya pencere yoksa alınmaz', () => {
    expect(canScreenshotTab({ id: 7, windowId: 1, active: false })).toBe(false);
    expect(canScreenshotTab({ id: 7, active: true })).toBe(false);
    expect(canScreenshotTab(null)).toBe(false);
  });
});
