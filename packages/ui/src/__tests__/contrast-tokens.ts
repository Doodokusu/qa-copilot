import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Kontrast testlerinin ortak yardımcısı: tokens.css çözülür (var() zincirleri dahil), WCAG 2.1 göreli
 * parlaklığıyla oran hesaplanır. Yarı saydam renk, altındaki zeminle birleştirilerek ölçülür.
 * Bağımlılık yok (renk kütüphanesi gerekmez: tokens.css yalnızca #rrggbb ve rgba() kullanır).
 */
const SRC = join(dirname(fileURLToPath(import.meta.url)), '..');
export const tokensCss = readFileSync(join(SRC, 'styles', 'tokens.css'), 'utf-8');

export type Tokens = Record<string, string>;
export const decls = (body: string): Tokens =>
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

const darkStart = tokensCss.indexOf("html[data-theme='dark']");
const hcStart = tokensCss.indexOf('@media (prefers-contrast: more)');
export const lightBase = decls(tokensCss.slice(0, darkStart));
export const darkBase = decls(tokensCss.slice(darkStart, hcStart >= 0 ? hcStart : undefined));
export const hc = mediaBlock(tokensCss);
export const hcRules = hc
  ? [...hc.matchAll(/([^{}]+)\{([^}]*)\}/g)].map((m) => ({ selectors: m[1]!.split(',').map((s) => s.trim()), tokens: decls(m[2]!) }))
  : [];

/** Bir temanın token tablosu: taban (+ istenirse yüksek kontrast kuralları, sırayla). */
export function resolveTheme(theme: 'light' | 'dark', highContrast: boolean): Tokens {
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

export type RGBA = { r: number; g: number; b: number; a: number };
export function color(tokens: Tokens, name: string, depth = 0): RGBA {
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

export const over = (f: RGBA, b: RGBA): RGBA => ({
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

export const ratio = (a: RGBA, b: RGBA) => {
  const [x, y] = [lum(a), lum(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};

export const SURFACES = ['--bg-canvas', '--bg-surface', '--bg-subtle', '--bg-hover'];
