import { describe, expect, it } from 'vitest';
import { createShadowInputTracker } from '../shadow-input.js';

describe('createShadowInputTracker — Shadow DOM alan değişikliği', () => {
  it('pozitif: shadow içi alan (hedef retarget edilmiş) input sonrası focusout’ta bir kez kaydedilir', () => {
    const t = createShadowInputTracker<object>();
    const field = {};
    const host = {}; // ev.target: shadow host'a retarget edilmiş
    t.markInput(field, host);
    t.markInput(field, host); // her tuş vuruşunda input gelir; yine tek kayıt
    expect(t.consumeOnFocusOut(field)).toBe(true);
    expect(t.consumeOnFocusOut(field)).toBe(false);
  });

  it('negatif: açık DOM alanı (hedef retarget edilmemiş) izlenmez; change dinleyicisi zaten kaydeder', () => {
    const t = createShadowInputTracker<object>();
    const field = {};
    t.markInput(field, field);
    expect(t.consumeOnFocusOut(field)).toBe(false);
  });

  it('negatif: input girilmeden odak kaybı (yalnızca tıklayıp çıkma) adım üretmez', () => {
    const t = createShadowInputTracker<object>();
    expect(t.consumeOnFocusOut({})).toBe(false);
  });

  it('alanlar birbirinden bağımsızdır; bir alanın kaydı diğerini tüketmez', () => {
    const t = createShadowInputTracker<object>();
    const a = {};
    const b = {};
    const host = {};
    t.markInput(a, host);
    t.markInput(b, host);
    expect(t.consumeOnFocusOut(a)).toBe(true);
    expect(t.consumeOnFocusOut(b)).toBe(true);
  });
});
