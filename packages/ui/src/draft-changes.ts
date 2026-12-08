import type { BugDraft } from '@qa-copilot/jira-kit';

/** Adım 3'te görünen ve AI'nın değiştirebildiği taslak alanları. */
export type DraftFieldKey =
  | 'title'
  | 'findingCategory'
  | 'severity'
  | 'stepsToReproduce'
  | 'expectedResult'
  | 'actualResult'
  | 'triageReasoning'
  | 'suspectedLayer'
  | 'missingInformation';

/** Ekrandaki sırayla alanlar ve bildirimde geçen adları. */
const FIELD_NAMES: ReadonlyArray<readonly [DraftFieldKey, string]> = [
  ['title', 'başlık'],
  ['findingCategory', 'bulgu türü'],
  ['severity', 'önem'],
  ['stepsToReproduce', 'adımlar'],
  ['expectedResult', 'beklenen'],
  ['actualResult', 'gerçekleşen'],
  ['triageReasoning', 'ön değerlendirme'],
  ['suspectedLayer', 'olası kaynak'],
  ['missingInformation', 'doğrulama noktaları'],
];

const normalize = (v: string | readonly string[]): string =>
  typeof v === 'string' ? v.trim() : v.map((line) => line.trim()).join('\n');

/**
 * AI yanıtıyla ekranda gerçekten değişecek alanlar (ekrandaki sırayla). Testçinin düzenlediği alan sayılmaz:
 * onun değeri korunur, ekranda değişmez. Görünmeyen alanlar (ortam, ön koşul, kanıt bağı) karşılaştırılmaz.
 */
export function changedDraftFields(
  before: BugDraft,
  after: BugDraft,
  edited: ReadonlySet<DraftFieldKey>,
): DraftFieldKey[] {
  return FIELD_NAMES.map(([key]) => key).filter(
    (key) => !edited.has(key) && normalize(before[key]) !== normalize(after[key]),
  );
}

/** "Ne oldu" bildirimi: değişen alan sayısı ve adları; değişiklik yoksa bunu açıkça söyler. */
export function aiChangeNotice(changed: readonly DraftFieldKey[]): string {
  if (changed.length === 0) return 'AI taslakta değişiklik önermedi.';
  const names = FIELD_NAMES.filter(([key]) => changed.includes(key)).map(([, name]) => name);
  return `AI ${changed.length} alanı güncelledi: ${names.join(', ')}.`;
}
