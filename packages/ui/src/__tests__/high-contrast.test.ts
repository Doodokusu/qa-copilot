import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * Yüksek kontrast teması (docs/09 §5, Dalga E): `@media (prefers-contrast: more)` token geçersiz kılmaları.
 * Piksel değil ÖLÇÜM: tokens.css çözülür (var() zincirleri dahil), WCAG göreli parlaklığıyla oranlar hesaplanır.
 * Eşik 7:1 (AAA metin); kontrol kenarlığı için 3:1 (WCAG 1.4.11).
 */
const SRC = join(dirname(fileURLToPath(import.meta.url)), '..');
const css = readFileSync(join(SRC, 'styles', 'tokens.css'), 'utf-8');

type Tokens = Record<string, string>;
const decls = (body: string): Tokens =>
  Object.fromEntries([...body.matchAll(/(--[a-z0-9-]+):\s*([^;]+);/g)].map((m) => [m[1]!, m[2]!.trim()]));

/** Süslü parantez dengesiyle `@media (prefers-contrast: more) { … }` gövdesi. */
function mediaBlock(src: string): string | null {
  const start = src.indexOf('@media (prefers-contrast: more)');
  if (start < 0) return null;
  const open = src.indexOf('{', start);
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    if (src[i] === '{') depth++;
    if (src[i] === '}' && --depth === 0) return src.slice(open + 1, i);
  }
  return null;
}

const darkStart = css.indexOf("html[data-theme='dark']");
const lightBase = decls(css.slice(0, darkStart));
const darkBase = decls(css.slice(darkStart, css.indexOf('@media (prefers-contrast: more)') >= 0 ? css.indexOf('@media (prefers-contrast: more)') : undefined));
const hc = mediaBlock(css);
const hcRules = hc
  ? [...hc.matchAll(/([^{}]+)\{([^}]*)\}/g)].map((m) => ({ selectors: m[1]!.split(',').map((s) => s.trim()), tokens: decls(m[2]!) }))
  : [];

/** Bir temanın yüksek kontrastlı token tablosu: taban + o temayı seçen kurallar (sırayla). */
function resolveTheme(theme: 'light' | 'dark', highContrast: boolean): Tokens {
  const t: Tokens = { ...(theme === 'light' ? lightBase : { ...lightBase, ...darkBase }) };
  if (highContrast) {
    for (const rule of hcRules) {
      const hits =
        theme === 'light'
          ? rule.selectors.includes(':root')
          : rule.selectors.some((s) => s.includes("[data-theme='dark']"));
      if (hits) Object.assign(t, rule.tokens);
    }
  }
  return t;
}

type RGBA = { r: number; g: number; b: number; a: number };
function color(tokens: Tokens, name: string, depth = 0): RGBA {
  const v = tokens[name];
  if (!v || depth > 8) throw new Error(`çözülemeyen token: ${name}`);
  const ref = /^var\((--[a-z0-9-]+)\)$/.exec(v);
  if (ref) return color(tokens, ref[1]!, depth + 1);
  let m = /^#([0-9a-f]{6})$/i.exec(v);
  if (m) {
    const n = parseInt(m[1]!, 16);
    return { r: n >> 16, g: (n >> 8) & 255, b: n & 255, a: 1 };
  }
  m = /^rgba?\(([^)]+)\)$/.exec(v);
  if (m) {
    const p = m[1]!.split(',').map(Number);
    return { r: p[0]!, g: p[1]!, b: p[2]!, a: p[3] ?? 1 };
  }
  throw new Error(`renk değil: ${name}=${v}`);
}
const over = (f: RGBA, b: RGBA): RGBA => ({
  r: f.r * f.a + b.r * (1 - f.a),
  g: f.g * f.a + b.g * (1 - f.a),
  b: f.b * f.a + b.b * (1 - f.a),
  a: 1,
});
const lum = (c: RGBA) => {
  const f = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
};
const ratio = (a: RGBA, b: RGBA) => {
  const [x, y] = [lum(a), lum(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};

const SURFACES = ['--bg-canvas', '--bg-surface', '--bg-subtle', '--bg-hover'];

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
