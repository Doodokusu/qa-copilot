import { describe, expect, it } from 'vitest';
import { fieldSource, limitState, maskedCountOf, LIMIT_NEAR_RATIO } from '../field-state.js';

describe('fieldSource: alanın değeri nereden geldi', () => {
  it('dokunulmamış alan: yerel taslakta "auto", AI/BYO önerisi varsa "ai"', () => {
    expect(fieldSource(null, false)).toBe('auto');
    expect(fieldSource(null, true)).toBe('ai');
  });
  it('kullanıcı yazdıysa kaynak ne olursa olsun "edited" (boş string de bir düzenlemedir)', () => {
    expect(fieldSource('x', false)).toBe('edited');
    expect(fieldSource('x', true)).toBe('edited');
    expect(fieldSource('', false)).toBe('edited');
  });
});

describe('limitState: sınıra yaklaşma yalnızca gerektiğinde görünür', () => {
  it('eşik %90: altı ok, eşikte near, sınırda full', () => {
    expect(LIMIT_NEAR_RATIO).toBe(0.9);
    expect(limitState(1799, 2000)).toBe('ok');
    expect(limitState(1800, 2000)).toBe('near');
    expect(limitState(1999, 2000)).toBe('near');
    expect(limitState(2000, 2000)).toBe('full');
    expect(limitState(449, 500)).toBe('ok');
    expect(limitState(450, 500)).toBe('near');
  });
});

describe('maskedCountOf: yazılan metinden kaç veri maskelenecek', () => {
  it('düz metinde 0, kişisel veride ≥ 1', () => {
    expect(maskedCountOf('Sayfa bos kaldi', {})).toBe(0);
    expect(maskedCountOf('Musteri ayse.demir@kurum.example.test ile denedim', {})).toBeGreaterThanOrEqual(1);
  });
});
