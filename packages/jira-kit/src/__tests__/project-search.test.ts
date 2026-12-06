import { describe, expect, it } from 'vitest';
import { foldProjectSearchText, projectMatchesFoldedQuery } from '../project-search.js';

const TCI = { key: 'TKP2371', name: 'TCI - Inflight Entertainment' };

describe('foldProjectSearchText / projectMatchesFoldedQuery (Türkçe i-varyantı katlama)', () => {
  it('küçük harfle yazılan "tci" ve "inflight" büyük I içeren proje adını bulur', () => {
    for (const q of ['tci', 'TCI', 'inflight', 'Inflight', 'tci - inflight entertainment', 'TKP', 'tkp2371']) {
      expect(projectMatchesFoldedQuery(TCI, foldProjectSearchText(q)), q).toBe(true);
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
    expect(projectMatchesFoldedQuery(TCI, foldProjectSearchText('kalite'))).toBe(false);
    expect(projectMatchesFoldedQuery({ key: 'OD', name: 'Ödeme' }, foldProjectSearchText('odeme'))).toBe(false);
  });
});
