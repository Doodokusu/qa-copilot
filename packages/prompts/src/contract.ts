import { FindingCategorySchema } from '@qa-copilot/core';
import { BugSeveritySchema, SuspectedLayerSchema, type FindingReport } from '@qa-copilot/jira-kit';
import type { SessionReport } from './schemas.js';

/**
 * Model yanıtı için TEK KAYNAKLI JSON sözleşmesi (bug taslağı + oturum özeti).
 *
 * Neden var: `json_object`/JSON modu yalnızca "geçerli JSON" garanti eder; alan adlarını ve enum değerlerini
 * modele söylemezsen model kendi şemasını uydurur ve Zod doğrulaması düşer. Bu sabitler sistem istemine
 * eklenir; BYO-Chat da aynısını kullanır (çift/sapan sözleşme olmaz).
 *
 * Drift koruması: alan tabloları `Record<keyof Şema, …>` olduğundan şemaya alan eklenirse derleme düşer;
 * enum değerleri doğrudan şemadan okunur; `contract.test.ts` her alanın istemde geçtiğini ayrıca denetler.
 */
export const CONTRACT_MARKER = 'YANIT BİÇİMİ (BAĞLAYICI)';

const options = (values: readonly string[]) => `"${values.join(' | ')}"`;

/** `null` = modelden istenmez (yalnızca yasaklayıcı kural cümlesinde anılır). */
const BUG_DRAFT_FIELDS: Record<keyof FindingReport, string | null> = {
  title: '"Kısa ve net bulgu başlığı (en fazla 120 karakter)"',
  findingCategory: options(FindingCategorySchema.options),
  severity: options(BugSeveritySchema.options),
  suspectedLayer: options(SuspectedLayerSchema.options),
  triageReasoning: '"Kanıta dayalı 1-2 cümle kök neden değerlendirmesi"',
  environmentSummary: null,
  preconditions: '["Ön koşul"]',
  stepsToReproduce: '["Adım 1", "Adım 2"]',
  expectedResult: '"Beklenen davranış"',
  actualResult: '"Gerçekleşen davranış"',
  technicalEvidenceJson: null,
  missingInformation: '["Kanıtta bulunmayan bilgi"]',
  evidenceRefs: '["n1", "s2"]',
  redactionsApplied: '0',
};

const SESSION_REPORT_FIELDS: Record<keyof SessionReport, string> = {
  charterTitle: '"Oturum başlığı (verilen başlığı koru)"',
  summary: '"2-4 cümlelik kapanış özeti"',
  coveredAreas: '["Gezilen alan veya adres"]',
  bugsCapturedCount: '0',
  risksAndQuestions: '["Risk veya açık soru"]',
  suggestedEdgeCases: '["Denenmesi önerilen uç durum"]',
};

function render<T extends object>(
  fields: Record<keyof T, string | null>,
  rules: readonly string[],
): string {
  const lines = Object.entries(fields as Record<string, string | null>)
    .filter((entry): entry is [string, string] => entry[1] !== null)
    .map(([key, example], i, all) => `  "${key}": ${example}${i < all.length - 1 ? ',' : ''}`);
  return [
    `${CONTRACT_MARKER}:`,
    'Yanıtını YALNIZCA aşağıdaki alanlara sahip tek bir geçerli JSON nesnesi olarak döndür; markdown çiti veya ek açıklama yazma. Alan adlarını aynen kullan, yenisini ekleme.',
    '{',
    ...lines,
    '}',
    ...rules.map((r) => `- ${r}`),
  ].join('\n');
}

export const BUG_DRAFT_JSON_CONTRACT = render<FindingReport>(BUG_DRAFT_FIELDS, [
  'findingCategory, severity ve suspectedLayer yalnızca yukarıda listelenen küçük harfli değerlerden biri olmalı; findingCategory\'yi kanıta göre seç.',
  'stepsToReproduce en az 1 öğe içermeli; her metin en fazla 500 karakter olmalı. Kanıtta olmayan adımı uydurma, eksiği missingInformation\'a yaz.',
  'evidenceRefs yalnızca kanıt yükünde gerçekten geçen id\'leri içermeli.',
  'redactionsApplied için kanıt yükündeki aynı adlı değeri aynen yaz (sistem yine de kendi sayısını kullanır).',
  'technicalEvidenceJson alanını yazma; sistem ekler.',
  'environmentSummary alanını yazma; sistem yakalanan ortamı (tarayıcı, sürüm, işletim sistemi, adres) aynen ekler.',
]);

export const SESSION_REPORT_JSON_CONTRACT = render<SessionReport>(SESSION_REPORT_FIELDS, [
  'bugsCapturedCount için kanıt yükündeki bundlesCount değerini yaz (sistem yine de kendi sayısını kullanır).',
  'Kanıtta olmayan alan, hata veya sonucu uydurma; emin olmadığını risksAndQuestions\'a yaz.',
]);
