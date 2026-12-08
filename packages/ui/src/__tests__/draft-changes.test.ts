import { describe, expect, it } from 'vitest';
import type { BugDraft } from '@qa-copilot/jira-kit';
import { aiChangeNotice, changedDraftFields, type DraftFieldKey } from '../draft-changes.js';

const BASE: BugDraft = {
  title: '[WEB] Kupon 500 hatası',
  findingCategory: 'functional',
  severity: 'high',
  suspectedLayer: 'backend',
  triageReasoning: 'Sunucu 500 döndü.',
  environmentSummary: 'Chrome 131',
  preconditions: [],
  stepsToReproduce: ['Kuponu uygula'],
  expectedResult: 'İndirim uygulanır',
  actualResult: 'HTTP 500 döner',
  missingInformation: ['Kupon kodu geçerli mi?'],
  evidenceRefs: [],
  redactionsApplied: 0,
};

const NONE: ReadonlySet<DraftFieldKey> = new Set();

describe('changedDraftFields: AI yanıtında testçinin göreceği değişen alanlar', () => {
  it('aynı taslakta değişen alan yoktur', () => {
    expect(changedDraftFields(BASE, { ...BASE }, NONE)).toEqual([]);
  });

  it('değişen alanları ekrandaki sırayla verir', () => {
    const after = { ...BASE, actualResult: 'Kupon uygulanmıyor', title: 'Yeni başlık', severity: 'critical' as const };
    expect(changedDraftFields(BASE, after, NONE)).toEqual(['title', 'severity', 'actualResult']);
  });

  it('liste alanlarını satır satır karşılaştırır', () => {
    expect(changedDraftFields(BASE, { ...BASE, stepsToReproduce: ['Kuponu uygula', 'Sepete dön'] }, NONE)).toEqual([
      'stepsToReproduce',
    ]);
    expect(changedDraftFields(BASE, { ...BASE, missingInformation: [] }, NONE)).toEqual(['missingInformation']);
  });

  it('yalnızca baştaki/sondaki boşluk farkı değişiklik sayılmaz', () => {
    expect(changedDraftFields(BASE, { ...BASE, title: `  ${BASE.title}\n` }, NONE)).toEqual([]);
  });

  it('testçinin düzenlediği alan sayılmaz: ekranda değişmez, korunur', () => {
    const after = { ...BASE, title: 'AI başlığı', expectedResult: 'AI beklenen' };
    expect(changedDraftFields(BASE, after, new Set<DraftFieldKey>(['title']))).toEqual(['expectedResult']);
  });

  it('ekranda gösterilmeyen alanlar (ortam, ön koşul, kanıt bağı) sayılmaz', () => {
    const after = { ...BASE, environmentSummary: 'Firefox', preconditions: ['Giriş yap'], evidenceRefs: ['net-1'] };
    expect(changedDraftFields(BASE, after, NONE)).toEqual([]);
  });
});

describe('aiChangeNotice: ne değişti, sayıyla ve adıyla', () => {
  it('değişiklik yoksa bunu açıkça söyler', () => {
    expect(aiChangeNotice([])).toBe('AI taslakta değişiklik önermedi.');
  });

  it('değişen alanları sayıyla ve ekrandaki adlarıyla sayar', () => {
    expect(aiChangeNotice(['title'])).toBe('AI 1 alanı güncelledi: başlık.');
    expect(aiChangeNotice(['actualResult', 'title', 'missingInformation'])).toBe(
      'AI 3 alanı güncelledi: başlık, gerçekleşen, doğrulama noktaları.',
    );
  });
});
