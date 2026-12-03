import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * "Tasarım lint": tasarım sistemi kuralları (AGENTS.md §4.2 ve tipografi ölçeği) kod taranarak otomatik denetlenir.
 * Bir ekran ya da stil bu kuralları ihlal ederse test, ihlal eden satırı gösterir.
 */
const SRC = join(import.meta.dirname, '..');
const read = (p: string) => readFileSync(join(SRC, p), 'utf-8');
const tsxFiles = (dir: string): string[] =>
  readdirSync(join(SRC, dir), { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? tsxFiles(join(dir, e.name)) : e.name.endsWith('.tsx') ? [join(dir, e.name)] : [],
  );
const lines = (src: string) => src.split('\n').map((text, i) => ({ n: i + 1, text }));

const uiCss = read('styles/ui.css');
const tokensCss = read('styles/tokens.css');
const components = [...tsxFiles('components'), 'AppShell.tsx'];

describe('tipografi ölçeği (--fs-*)', () => {
  it('tokens.css 6 kademeyi artan sırada tanımlar', () => {
    const sizes = ['2xs', 'xs', 'sm', 'md', 'lg', 'xl'].map((k) => {
      const m = new RegExp(`--fs-${k}:\\s*([0-9.]+)px`).exec(tokensCss);
      expect(m, `--fs-${k} tanımlı olmalı`).not.toBeNull();
      return Number(m![1]);
    });
    expect([...sizes].sort((a, b) => a - b)).toEqual(sizes);
    expect(new Set(sizes).size).toBe(sizes.length);
  });

  it('ui.css içindeki her font-size ölçekten gelir (ham px yok)', () => {
    const bad = lines(uiCss).filter(({ text }) => /font-size:\s*(?![\s]|var\(--fs-)/.test(text));
    expect(bad, `ham font-size: ${JSON.stringify(bad)}`).toEqual([]);
  });

  it('lint kuralının kendisi: ham px yakalanır, ölçek değişkeni geçer (boş geçmesin)', () => {
    const rule = /font-size:\s*(?![\s]|var\(--fs-)/;
    expect(rule.test('  font-size: 12px;')).toBe(true);
    expect(rule.test('font-size:13.5px')).toBe(true);
    expect(rule.test('  font-size: var(--fs-xs);')).toBe(false);
  });

  it('bileşenlerde sayısal inline fontSize yok (ölçek değişkeni ya da sınıf kullanılır)', () => {
    const bad = components.flatMap((f) =>
      lines(read(f))
        .filter(({ text }) => /fontSize:\s*[0-9]/.test(text))
        .map(({ n, text }) => `${f}:${n} ${text.trim()}`),
    );
    expect(bad).toEqual([]);
  });
});

describe('renk disiplini (AGENTS.md §4.2): sabit hex/rgb yalnızca tokens.css içinde', () => {
  it('ui.css sabit renk içermez', () => {
    const bad = lines(uiCss).filter(({ text }) => /#[0-9a-fA-F]{3,8}\b|rgba?\(\s*\d/.test(text));
    expect(bad, `ui.css sabit renk: ${JSON.stringify(bad)}`).toEqual([]);
  });

  it('bileşenler (tsx) sabit hex renk içermez', () => {
    const bad = components.flatMap((f) =>
      lines(read(f))
        .filter(({ text }) => /['"`]#[0-9a-fA-F]{3,8}['"`]|#[0-9a-fA-F]{6}\b/.test(text))
        .map(({ n, text }) => `${f}:${n} ${text.trim()}`),
    );
    expect(bad).toEqual([]);
  });
});

describe('klavye odağı', () => {
  it('global :focus-visible kuralı tüm etkileşimli öğeleri kapsar (a, button, input, select, textarea, [tabindex])', () => {
    const block = /([^{}]*:focus-visible[^{}]*)\{[^}]*--focus-ring[^}]*\}/.exec(uiCss);
    expect(block, ':focus-visible kuralı --focus-ring kullanmalı').not.toBeNull();
    for (const sel of ['a', 'button', 'input', 'select', 'textarea', '[tabindex]']) {
      expect(block![1], `${sel}:focus-visible eksik`).toContain(`${sel}:focus-visible`);
    }
  });

  it('outline: none kullanılmaz (odak göstergesi kaybolmasın)', () => {
    expect(lines(uiCss).filter(({ text }) => /outline:\s*none/.test(text))).toEqual([]);
  });
});
