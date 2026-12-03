import { describe, expect, it } from 'vitest';
import { describeClickTarget, isSensitiveInput } from '../capture-guard.js';

describe('Hassas alan eşleşmesi — kelime tabanlı (yanlış pozitif ve boşluk testleri)', () => {
  it('pozitif: denetimde kaçan alan adları artık bloklanır', () => {
    const sensitive = [
      { name: 'passcode' },
      { name: 'security_code' },
      { name: 'ccv' },
      { name: 'api_key' },
      { name: 'apiKey' },
      { name: 'csrf_token' },
      { name: 'ssn' },
      { name: 'cc_number' },
      { name: 'tc_no' },
      { name: 'verification_code' },
      { name: 'sms_kodu' },
      { ariaLabel: 'Güvenlik Kodu' },
      { name: 'newPassword' },
      { name: 'cardCvv' },
      { placeholder: 'PIN kodunuz' },
      { id: 'otpCode' },
      { labelText: 'Kredi kartı numarası' },
      { labelText: 'Credit card number' },
      { title: 'Şifre' },
    ];
    for (const meta of sensitive) expect(isSensitiveInput({ type: 'text', ...meta }), JSON.stringify(meta)).toBe(true);
  });

  it('negatif: shipping_address, mapping, typing, topping, hotpink ve diğer masum alanlar bloklanmaz', () => {
    const innocent = [
      { name: 'shipping_address' },
      { name: 'mapping' },
      { name: 'typing' },
      { name: 'topping' },
      { id: 'hotpink' },
      { name: 'tokenizer' },
      { name: 'couponCode', placeholder: 'Kupon kodu girin' },
      { name: 'orderNote' },
      { name: 'city' },
      { labelText: 'Teslimat adresi' },
      { ariaLabel: 'Ürün ara' },
      { name: 'zipCode' },
    ];
    for (const meta of innocent) expect(isSensitiveInput({ type: 'text', ...meta }), JSON.stringify(meta)).toBe(false);
  });

  it('autocomplete current-password / new-password ve one-time-code bloklanır', () => {
    expect(isSensitiveInput({ type: 'text', autocomplete: 'new-password' })).toBe(true);
    expect(isSensitiveInput({ type: 'text', autocomplete: 'current-password' })).toBe(true);
    expect(isSensitiveInput({ type: 'text', autocomplete: 'email' })).toBe(false);
  });
});

describe('Tıklama etiketi — ham DOM metni okunmaz', () => {
  const base = { tag: 'div', interactive: false, editable: false };

  it('negatif: contenteditable, textarea ve düzenlenebilir öğelerin metni etikete girmez', () => {
    expect(describeClickTarget({ ...base, editable: true, text: 'gizli not içeriği' })).toBe('div');
    expect(describeClickTarget({ ...base, tag: 'textarea', editable: true, text: 'varsayılan içerik' })).toBe('textarea');
    expect(describeClickTarget({ ...base, tag: 'input', editable: true, name: 'q', text: 'x' })).toBe('input#q');
  });

  it('negatif: etkileşimli olmayan öğenin (td/div/span) ekrandaki metni okunmaz', () => {
    expect(describeClickTarget({ ...base, tag: 'td', text: '4111 1111 1111 1111' })).toBe('td');
  });

  it('pozitif: buton ve bağlantı metni etikete girer; aria-label önceliklidir', () => {
    expect(describeClickTarget({ ...base, tag: 'button', interactive: true, text: 'Kuponu Uygula' })).toBe('Kuponu Uygula');
    expect(describeClickTarget({ ...base, tag: 'button', interactive: true, text: 'x', ariaLabel: 'Sepeti aç' })).toBe('Sepeti aç');
  });

  it('uzun rakam dizileri maskelenir, etiket 60 karakterle sınırlanır', () => {
    expect(describeClickTarget({ ...base, tag: 'a', interactive: true, text: 'Sipariş 123456789 detayı' })).toBe('Sipariş *** detayı');
    expect(describeClickTarget({ ...base, tag: 'a', interactive: true, text: 'x'.repeat(200) })).toHaveLength(60);
  });

  it('pozitif: metin yoksa title, sonra name/id, sonra etiket adı kullanılır', () => {
    expect(describeClickTarget({ ...base, tag: 'button', interactive: true, title: 'Kapat' })).toBe('Kapat');
    expect(describeClickTarget({ ...base, tag: 'button', interactive: true, id: 'save' })).toBe('button#save');
    expect(describeClickTarget({ ...base, tag: 'section' })).toBe('section');
  });
});
