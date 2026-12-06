import { FindingCategorySchema } from '@qa-copilot/core';
import { BugSeveritySchema, SuspectedLayerSchema } from '@qa-copilot/jira-kit';

/**
 * Model yanıtı için ŞEMA ÖNCESİ tolerans katmanı.
 *
 * İlke: yalnızca (a) sistemin zaten yerelde ezdiği/bilemeyeceği alanları ve (b) anlamı değiştirmeyen küçük
 * biçim sapmalarını (büyük/küçük harf, eş anlamlı, metin yerine dizi) düzeltir. İÇERİK UYDURMAZ: başlık, adım,
 * beklenen/gerçekleşen sonuç eksikse ya da önem derecesi tanınmıyorsa değer olduğu gibi bırakılır ve Zod reddeder
 * (Mock yedeği devreye girer). Çıktı sonra yine `sanitizeBugDraftOutput` ile maskelenip yeniden doğrulanır.
 */
type Rec = Record<string, unknown>;

const isRec = (v: unknown): v is Rec => v !== null && typeof v === 'object' && !Array.isArray(v);

const SEVERITY_ALIASES: Readonly<Record<string, string>> = {
  blocker: 'critical',
  urgent: 'critical',
  p0: 'critical',
  sev1: 'critical',
  kritik: 'critical',
  major: 'high',
  p1: 'high',
  sev2: 'high',
  yüksek: 'high',
  yuksek: 'high',
  normal: 'medium',
  moderate: 'medium',
  p2: 'medium',
  sev3: 'medium',
  orta: 'medium',
  minor: 'low',
  trivial: 'low',
  p3: 'low',
  sev4: 'low',
  düşük: 'low',
  dusuk: 'low',
};

function normalizeSeverity(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  const key = value.trim().toLowerCase();
  if ((BugSeveritySchema.options as readonly string[]).includes(key)) return key;
  return SEVERITY_ALIASES[key] ?? value; // tanınmıyorsa UYDURMA: Zod reddetsin
}

function normalizeCategory(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  const key = value.trim().toLowerCase().replace(/[\s_/]+/g, '-');
  return (FindingCategorySchema.options as readonly string[]).includes(key) ? key : 'other';
}

function normalizeLayer(value: unknown): unknown {
  if (value === undefined || value === null) return 'unknown';
  if (typeof value !== 'string') return value;
  const key = value.trim().toLowerCase();
  return (SuspectedLayerSchema.options as readonly string[]).includes(key) ? key : 'unknown';
}

const LIST_PREFIX_RE = /^\s*(?:\d+\s*[.)]|[-*•])\s*/;

/** Dizi yerine satırlı metin gelirse numaralandırma/madde işaretini soyup diziye çevirir. */
function toList(value: unknown, whenMissing: 'empty' | 'keep'): unknown {
  if (value === undefined || value === null) return whenMissing === 'empty' ? [] : value;
  if (typeof value === 'string') {
    return value
      .split(/\r?\n/)
      .map((line) => line.replace(LIST_PREFIX_RE, '').trim())
      .filter((line) => line.length > 0);
  }
  return value;
}

const isNonNegativeInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0;

/** Model ortam yazmadığında şemayı geçmek için; yerel ortam bilinmiyorsa görünen metin budur. */
export const ENVIRONMENT_PLACEHOLDER = 'Ortam bilgisi yakalanmadı';

/** Bug taslağı adayını Zod'dan önce normalize eder. Nesne değilse olduğu gibi döner (Zod reddeder). */
export function normalizeBugDraftCandidate(raw: unknown): unknown {
  if (!isRec(raw)) return raw;
  const out: Rec = { ...raw };

  if ('severity' in out) out['severity'] = normalizeSeverity(out['severity']);
  if (out['findingCategory'] !== undefined && out['findingCategory'] !== null) {
    out['findingCategory'] = normalizeCategory(out['findingCategory']);
  } else {
    delete out['findingCategory']; // şema varsayılanı ('functional') geçerli olsun
  }
  out['suspectedLayer'] = normalizeLayer(out['suspectedLayer']);

  out['preconditions'] = toList(out['preconditions'], 'empty');
  out['missingInformation'] = toList(out['missingInformation'], 'empty');
  out['evidenceRefs'] = toList(out['evidenceRefs'], 'empty');
  if ('stepsToReproduce' in out) out['stepsToReproduce'] = toList(out['stepsToReproduce'], 'keep');

  // Yerelde ezilen ortam satırı: model artık yazmaz (sözleşme); boşsa yer tutucu, gerçek değeri
  // sanitizeBugDraftOutput / parseByoChatResponse yakalanan ortamdan yazar
  const env = out['environmentSummary'];
  if (typeof env !== 'string' || env.trim().length === 0) out['environmentSummary'] = ENVIRONMENT_PLACEHOLDER;

  // Yerelde zaten ezilen sayaç: model atladıysa/bozduysa 0 (sanitizeBugDraftOutput gerçek değeri yazar)
  if (!isNonNegativeInt(out['redactionsApplied'])) out['redactionsApplied'] = 0;

  const tech = out['technicalEvidenceJson'];
  if (tech === null) delete out['technicalEvidenceJson'];
  else if (isRec(tech) || Array.isArray(tech)) out['technicalEvidenceJson'] = JSON.stringify(tech);

  return out;
}

export interface SessionReportFallbacks {
  charterTitle?: string | undefined;
  bugsCapturedCount?: number | undefined;
}

/** Oturum özeti adayını normalize eder; modelin bilemeyeceği alanlar yerel değerlerle tamamlanır. */
export function normalizeSessionReportCandidate(raw: unknown, fallbacks: SessionReportFallbacks = {}): unknown {
  if (!isRec(raw)) return raw;
  const out: Rec = { ...raw };

  const title = out['charterTitle'];
  if ((typeof title !== 'string' || title.trim().length === 0) && fallbacks.charterTitle) {
    out['charterTitle'] = fallbacks.charterTitle;
  }
  for (const key of ['coveredAreas', 'risksAndQuestions', 'suggestedEdgeCases']) {
    out[key] = toList(out[key], 'empty');
  }
  if (!isNonNegativeInt(out['bugsCapturedCount'])) {
    out['bugsCapturedCount'] = isNonNegativeInt(fallbacks.bugsCapturedCount) ? fallbacks.bugsCapturedCount : 0;
  }
  return out;
}
