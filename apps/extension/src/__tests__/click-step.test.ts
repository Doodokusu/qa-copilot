import { describe, expect, it } from 'vitest';
import { describeClickStep, type ClickTargetInfo } from '../capture-guard.js';

const div: ClickTargetInfo = { tag: 'div', interactive: false, editable: false };

describe('describeClickStep — "div öğesine tıklandı" yerine bağlamlı adım', () => {
  it('geriye dönük uyum: adı olan etkileşimli öğe eskisi gibi yazılır', () => {
    expect(describeClickStep({ ...div, tag: 'button', interactive: true, text: 'Kuponu Uygula' })).toBe('"Kuponu Uygula" öğesine tıklandı');
    expect(describeClickStep({ ...div, tag: 'button', interactive: true, ariaLabel: 'Sepeti aç' })).toBe('"Sepeti aç" öğesine tıklandı');
  });

  it('bağlam yoksa eski çıplak etiket davranışı korunur', () => {
    expect(describeClickStep(div)).toBe('"div" öğesine tıklandı');
    expect(describeClickStep({ ...div, tag: 'button', interactive: true, id: 'save' })).toBe('"button#save" öğesine tıklandı');
  });

  it('test kimliği (data-testid) çıplak etiketten önce gelir; adı olan öğe test kimliğinden önce gelir', () => {
    expect(describeClickStep(div, { testId: 'suggestion-item' })).toBe('"suggestion-item" öğesine tıklandı');
    expect(describeClickStep({ ...div, tag: 'button', interactive: true, text: 'Kaydet' }, { testId: 'save-btn' })).toBe('"Kaydet" öğesine tıklandı');
  });

  it('öneri listesi: odaktaki alanın etiketi ve sıra yazılır (metin okunmaz)', () => {
    expect(describeClickStep(div, { role: 'option', position: 3, fieldLabel: 'E-posta' })).toBe(
      '"E-posta" alanının öneri listesinde 3. seçeneğe tıklandı',
    );
    expect(describeClickStep(div, { role: 'option', ownerLabel: 'Kayıtlı hesaplar' })).toBe('"Kayıtlı hesaplar" listesinde seçeneğe tıklandı');
    expect(describeClickStep(div, { role: 'option', position: 2 })).toBe('Listede 2. seçeneğe tıklandı');
  });

  it('liste öğesi, ağaç öğesi, satır ve hücre', () => {
    expect(describeClickStep({ ...div, tag: 'li' }, { role: 'listitem', position: 4 })).toBe('Listede 4. öğeye tıklandı');
    expect(describeClickStep(div, { role: 'listitem', ownerLabel: 'Sepet' })).toBe('"Sepet" listesinde öğeye tıklandı');
    expect(describeClickStep(div, { role: 'treeitem', position: 1 })).toBe('Ağaçta 1. öğeye tıklandı');
    expect(describeClickStep({ ...div, tag: 'tr' }, { role: 'row', position: 5, ownerLabel: 'Siparişler' })).toBe('"Siparişler" tablosunda 5. satıra tıklandı');
    expect(describeClickStep({ ...div, tag: 'td' }, { role: 'cell', position: 2, rowPosition: 3 })).toBe('Tabloda 3. satır 2. sütundaki hücreye tıklandı');
    expect(describeClickStep({ ...div, tag: 'td' }, { role: 'cell', position: 2 })).toBe('Tabloda 2. hücreye tıklandı');
  });

  it('rolsüz tıklanabilir öğe: odaktaki alan ya da bölüm adı çıplak etiketin yerine geçer', () => {
    expect(describeClickStep(div, { role: 'clickable', fieldLabel: 'Kullanıcı adı' })).toBe('"Kullanıcı adı" alanının odaktayken bir div öğesine tıklandı');
    expect(describeClickStep(div, { role: 'clickable', ownerLabel: 'Giriş' })).toBe('"Giriş" bölümünde bir div öğesine tıklandı');
  });

  it('GÜVENLİK: etkileşimli olmayan öğenin metni hiçbir yolla etikete girmez; uzun rakamlar maskelenir', () => {
    const card = { ...div, tag: 'td', text: '4111 1111 1111 1111' };
    expect(describeClickStep(card, { role: 'cell', position: 1 })).not.toContain('4111');
    expect(describeClickStep(div, { testId: 'kart-4111111111111111' })).toBe('"kart-***" öğesine tıklandı');
    expect(describeClickStep(div, { role: 'option', fieldLabel: 'IBAN 123456789012' })).toContain('IBAN ***');
  });
});
