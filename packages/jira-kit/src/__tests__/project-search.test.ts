import { describe, expect, it } from 'vitest';
import { foldProjectSearchText, projectMatchesFoldedQuery } from '../project-search.js';

const DPI = { key: 'DEMO2371', name: 'DPI - Inventory Demo' };

describe('foldProjectSearchText / projectMatchesFoldedQuery (Türkçe i-varyantı katlama)', () => {
  it('küçük harfle yazılan "dpi" ve "inventory" büyük I içeren proje adını bulur', () => {
    for (const q of ['dpi', 'DPI', 'inventory', 'Inventory', 'dpi - inventory demo', 'DEMO', 'demo2371']) {
      expect(projectMatchesFoldedQuery(DPI, foldProjectSearchText(q)), q).toBe(true);
    }
  });

  it('Türkçe noktalı/noktasız i farkı aramayı bölmez (İstanbul ~ Istanbul ~ istanbul)', () => {
    const ist = { key: 'IST', name: 'İstanbul Ödeme' };
    for (const q of ['istanbul', 'Istanbul', 'İSTANBUL', 'ıstanbul', 'ist']) {
      expect(projectMatchesFoldedQuery(ist, foldProjectSearchText(q)), q).toBe(true);
    }
    expect(foldProjectSearchText('  İstanbul   Ödeme ')).toBe('istanbul ödeme');
  });

  it('negatif: ilgisiz sorgu eşleşmez; diğer Türkçe harfler katlanmaz (ö ≠ o)', () => {
    expect(projectMatchesFoldedQuery(DPI, foldProjectSearchText('kalite'))).toBe(false);
    expect(projectMatchesFoldedQuery({ key: 'OD', name: 'Ödeme' }, foldProjectSearchText('odeme'))).toBe(false);
  });
});
