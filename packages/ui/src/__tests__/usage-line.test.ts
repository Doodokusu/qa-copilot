import { describe, expect, it } from 'vitest';
import { describeLlmUsage } from '../usage-line.js';

/** v0.4 T4: sağlayıcı token kullanımı tek satırda; tahmin yalnızca ipucunda. */
describe('describeLlmUsage', () => {
  it('ölçülen kullanım Türkçe binlik ayracıyla yazılır', () => {
    expect(
      describeLlmUsage({ status: 'measured', inputTokens: 1240, outputTokens: 310, attempts: 1 }, { usedFallback: false }),
    ).toEqual({ text: '1.240 giriş, 310 çıkış tokenı' });
  });

  it('önbellek ve birden çok deneme satıra eklenir; tahmin ipucuna gider', () => {
    expect(
      describeLlmUsage(
        { status: 'measured', inputTokens: 1240, outputTokens: 310, cacheReadTokens: 900, attempts: 2 },
        { usedFallback: false, estimatedTokens: 1100 },
      ),
    ).toEqual({ text: '1.240 giriş (900 önbellekten), 310 çıkış tokenı (2 deneme)', estimate: 'Yerel tahmin: ~1.100 token' });
  });

  it('yedeğe düşüldüyse uzak denemenin kullanımı olduğu söylenir', () => {
    expect(
      describeLlmUsage({ status: 'measured', inputTokens: 1240, outputTokens: 310, attempts: 1 }, { usedFallback: true })?.text,
    ).toBe('Uzak deneme: 1.240 giriş, 310 çıkış tokenı');
  });

  it('sağlayıcı sayı göndermediyse bunu açıkça söyler', () => {
    expect(describeLlmUsage({ status: 'unreported', attempts: 1 }, { usedFallback: false })?.text).toBe(
      'Sağlayıcı token kullanımını bildirmedi.',
    );
  });

  it('negatif: uzak çağrı yoksa, yedekte sayaç okunamadıysa ya da alan şemaya uymuyorsa satır yok', () => {
    expect(describeLlmUsage(undefined, { usedFallback: true })).toBeNull();
    expect(describeLlmUsage({ status: 'unreported', attempts: 1 }, { usedFallback: true })).toBeNull();
    expect(describeLlmUsage({ status: 'measured', inputTokens: -1, outputTokens: 3, attempts: 1 }, { usedFallback: false })).toBeNull();
    expect(
      describeLlmUsage({ status: 'measured', inputTokens: 1, outputTokens: 3, attempts: 1, html: '<b>' }, { usedFallback: false }),
    ).toBeNull();
  });
});
