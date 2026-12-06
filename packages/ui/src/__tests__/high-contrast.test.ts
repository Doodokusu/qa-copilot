import { describe, expect, it } from 'vitest';
import { SURFACES, color, darkBase, hc, hcRules, lightBase, over, ratio, resolveTheme, tokensCss as css } from './contrast-tokens.js';

/**
 * Yüksek kontrast teması (docs/09 §5, Dalga E): `@media (prefers-contrast: more)` token geçersiz kılmaları.
 * Piksel değil ÖLÇÜM: tokens.css çözülür (var() zincirleri dahil), WCAG göreli parlaklığıyla oranlar hesaplanır.
 * Eşik 7:1 (AAA metin); kontrol kenarlığı için 3:1 (WCAG 1.4.11).
 */
describe('yüksek kontrast teması (prefers-contrast: more)', () => {
  it('tokens.css tam bir @media (prefers-contrast: more) bloğu içerir ve yalnızca var olan token\'ları geçersiz kılar', () => {
    expect(hc, 'blok yok').not.toBeNull();
    const overridden = hcRules.flatMap((r) => Object.keys(r.tokens));
    expect(overridden.length).toBeGreaterThan(5);
    for (const name of overridden) expect(lightBase, `${name} tabanda tanımlı olmalı (yazım hatası)`).toHaveProperty(name);
  });

  it('lint kuralının kendisi: normal temada bu çiftlerin bir kısmı 7:1 altında (blok boşuna değil)', () => {
    const t = resolveTheme('light', false);
    expect(ratio(color(t, '--text-muted'), color(t, '--bg-hover'))).toBeLessThan(7);
    expect(ratio(color(t, '--border-strong'), color(t, '--bg-surface'))).toBeLessThan(3);
  });

  for (const theme of ['light', 'dark'] as const) {
    describe(theme, () => {
      const t = resolveTheme(theme, true);
      const surface = color(t, '--bg-surface');

      it.each(['--text-primary', '--text-secondary', '--text-muted'])('%s tüm yüzeylerde ≥ 7:1', (token) => {
        for (const s of SURFACES) {
          expect(ratio(color(t, token), color(t, s)), `${token} / ${s}`).toBeGreaterThanOrEqual(7);
        }
      });

      it('vurgu: --accent yüzeyde ≥ 7:1; --accent-fg hem --accent hem --accent-hover üzerinde ≥ 7:1; --accent-strong yumuşak vurgu üzerinde ≥ 7:1', () => {
        expect(ratio(color(t, '--accent'), surface)).toBeGreaterThanOrEqual(7);
        expect(ratio(color(t, '--accent-fg'), color(t, '--accent'))).toBeGreaterThanOrEqual(7);
        expect(ratio(color(t, '--accent-fg'), color(t, '--accent-hover'))).toBeGreaterThanOrEqual(7);
        expect(ratio(color(t, '--accent-strong'), over(color(t, '--accent-soft'), surface))).toBeGreaterThanOrEqual(7);
      });

      it.each([
        ['--status-danger', '--status-danger-soft'],
        ['--status-warn', '--status-warn-soft'],
      ])('anlam rengi %s hem yüzeyde hem %s üzerinde, hem de sönük/üzerine gelinen yüzeylerde ≥ 7:1', (fg, soft) => {
        expect(ratio(color(t, fg), over(color(t, soft), surface))).toBeGreaterThanOrEqual(7);
        for (const s of SURFACES) expect(ratio(color(t, fg), color(t, s)), `${fg} / ${s}`).toBeGreaterThanOrEqual(7);
      });

      it('kontrol/çerçeve kenarlıkları yüzeyde ≥ 3:1 (WCAG 1.4.11); vurgu ve anlam kenarlıkları opak', () => {
        for (const b of ['--border-strong', '--border-subtle', '--accent-border', '--status-danger-border', '--status-warn-border', '--status-safe-border']) {
          const c = color(t, b);
          expect(c.a, `${b} opak olmalı`).toBe(1);
          expect(ratio(c, surface), b).toBeGreaterThanOrEqual(3);
        }
      });

      it('yalnızca anlam rengi hex içerir; geri kalanı mevcut token\'lara bağlanır (tek vurgu kuralı)', () => {
        const own = hcRules
          .filter((r) => (theme === 'light' ? r.selectors.includes(':root') : r.selectors.some((s) => s.includes("[data-theme='dark']"))))
          .flatMap((r) => Object.entries(r.tokens));
        for (const [name, v] of own) {
          if (/^#[0-9a-f]{6}$/i.test(v)) expect(name, `${name}=${v}`).toMatch(/^--status-(danger|warn)$/);
          else expect(v, `${name}`).toMatch(/^var\(--[a-z0-9-]+\)$/);
        }
      });
    });
  }

  it('kaynak sırası: blok koyu tema tabanından SONRA gelir (eşit özgüllükte sonraki kazanır; yoksa koyu taban ezer)', () => {
    expect(css.indexOf('@media (prefers-contrast: more)')).toBeGreaterThan(css.indexOf('color-scheme: dark'));
  });

  it('özgüllük kalkanı: yalnızca :root\'a yazılan açık tema değerleri koyu temada da tanımlı token\'lardır (koyu taban kazanır, sızma yok)', () => {
    for (const rule of hcRules) {
      if (rule.selectors.length === 1 && rule.selectors[0] === ':root') {
        for (const name of Object.keys(rule.tokens)) expect(darkBase, `${name} koyu tabanda tanımlı olmalı`).toHaveProperty(name);
      }
    }
  });
});
