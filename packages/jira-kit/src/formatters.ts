import { FINDING_CATEGORY_LABELS } from '@qa-copilot/core';
import type { BugDraft, FindingReport } from './schemas.js';

const SEVERITY_LABEL_TR: Record<BugDraft['severity'], string> = {
  critical: 'Kritik (S1)',
  high: 'Yüksek (S2)',
  medium: 'Orta (S3)',
  low: 'Düşük (S4)',
};

const LAYER_LABEL_TR: Record<BugDraft['suspectedLayer'], string> = {
  frontend: 'Frontend',
  backend: 'Backend API',
  mobile: 'Mobil',
  data: 'Veri',
  unknown: 'İnceleme Gerekli',
};

const JIRA_SUMMARY_MAX = 255;

/** Satır sonlarını tek boşluğa indirir (tablo hücresi, başlık ve liste öğesi tek satır kalsın). */
function flattenLines(text: string): string {
  return text.replace(/\s*[\r\n]+\s*/g, ' ').trim();
}

/** Jira summary kuralları: tek satır, en fazla 255 karakter. */
export function normalizeSummary(text: string): string {
  const flat = flattenLines(text).replace(/[ \t]{2,}/g, ' ');
  return flat.length > JIRA_SUMMARY_MAX ? `${flat.slice(0, JIRA_SUMMARY_MAX - 1)}…` : flat;
}

/**
 * Jira Wiki Markup için güvenilmeyen (kanıt / LLM) metni kaçışlar:
 * makro ({code}), bağlantı/etiket ([~user], [x|url]), görsel (!url!) ve tablo (|) sözdizimi etkisizleşir.
 * Yalnızca güvenlik açısından anlamlı karakterler kaçışlanır; sade metin okunur kalır.
 */
export function escapeWikiInline(text: string): string {
  return flattenLines(text).replace(/[\\{}[\]|!]/g, (m) => `\\${m}`);
}

/** Wiki {code} bloğunu içerikten kapatmayı engeller. */
function neutralizeWikiMacroClose(text: string): string {
  return text.replace(/\{(code|noformat)(?=[:}])/gi, '{ $1');
}

/**
 * Markdown için güvenilmeyen metni kaçışlar: bağlantı (`](`) ve görsel (`![`) sözdizimi, ters tırnak ve HTML (<).
 * Masum köşeli parantezler ([WEB], [REDACTED:EMAIL_1]) olduğu gibi kalır.
 */
export function escapeMarkdownInline(text: string): string {
  return flattenLines(text)
    .replace(/\\/g, '\\\\')
    .replace(/`/g, '\\`')
    .replace(/!\[/g, '!\\[')
    .replace(/\]\(/g, ']\\(')
    .replace(/</g, '&lt;');
}

/** İçerikteki en uzun ters tırnak dizisinden uzun bir çit üretir. */
function markdownFence(content: string): string {
  const longest = Math.max(0, ...(content.match(/`+/g) ?? []).map((r) => r.length));
  return '`'.repeat(Math.max(3, longest + 1));
}

/**
 * Araç-agnostik standart Markdown bulgu raporu (GitHub Issues, Linear, Azure DevOps,
 * Notion, Slack/Teams veya genel raporlama için).
 */
export function formatStandardMarkdown(draft: BugDraft): string {
  const lines: string[] = [
    `## ${escapeMarkdownInline(draft.title)}`,
    '',
    `- **Bulgu Türü:** ${FINDING_CATEGORY_LABELS[draft.findingCategory]}`,
    `- **Ortam:** ${escapeMarkdownInline(draft.environmentSummary)}`,
    `- **Önem Derecesi:** ${SEVERITY_LABEL_TR[draft.severity]}`,
    `- **Ön Triyaj:** ${LAYER_LABEL_TR[draft.suspectedLayer]} — ${escapeMarkdownInline(draft.triageReasoning)}`,
    `- **Gizlilik:** Yerel PII maskeleme uygulandı (${draft.redactionsApplied} öğe temizlendi)`,
    '',
  ];

  if (draft.preconditions.length > 0) {
    lines.push('### Ön Koşullar');
    for (const p of draft.preconditions) {
      lines.push(`- ${escapeMarkdownInline(p)}`);
    }
    lines.push('');
  }

  lines.push('### Yeniden Üretme Adımları');
  draft.stepsToReproduce.forEach((step, idx) => {
    lines.push(`${idx + 1}. ${escapeMarkdownInline(step)}`);
  });
  lines.push('');

  lines.push('### Beklenen / Gerçekleşen');
  lines.push(`- **Beklenen:** ${escapeMarkdownInline(draft.expectedResult)}`);
  lines.push(`- **Gerçekleşen:** ${escapeMarkdownInline(draft.actualResult)}`);

  if (draft.missingInformation.length > 0) {
    lines.push('');
    lines.push('> **Doğrulanması Önerilen Noktalar:**');
    for (const m of draft.missingInformation) {
      lines.push(`> - ${escapeMarkdownInline(m)}`);
    }
  }

  if (draft.technicalEvidenceJson) {
    lines.push('');
    lines.push('### Maskelenmiş Teknik Kanıt Özeti');
    const fence = markdownFence(draft.technicalEvidenceJson);
    lines.push(`${fence}json`);
    lines.push(draft.technicalEvidenceJson);
    lines.push(fence);
  }

  return lines.join('\n');
}

/**
 * Araç-agnostik sade düz metin bulgu raporu (e-posta, Slack/Teams, herhangi bir ticket aracı).
 */
export function formatPlainText(draft: BugDraft): string {
  const lines: string[] = [
    draft.title,
    '='.repeat(Math.min(72, draft.title.length)),
    `Bulgu Türü: ${FINDING_CATEGORY_LABELS[draft.findingCategory]}`,
    `Ortam: ${draft.environmentSummary}`,
    `Önem: ${SEVERITY_LABEL_TR[draft.severity]}`,
    `Ön Triyaj: ${LAYER_LABEL_TR[draft.suspectedLayer]} — ${draft.triageReasoning}`,
    `Gizlilik: ${draft.redactionsApplied} hassas öğe yerelde maskelendi`,
    '',
  ];

  if (draft.preconditions.length > 0) {
    lines.push('ÖN KOŞULLAR');
    for (const p of draft.preconditions) lines.push(`- ${p}`);
    lines.push('');
  }

  lines.push('YENİDEN ÜRETME ADIMLARI');
  draft.stepsToReproduce.forEach((s, idx) => lines.push(`${idx + 1}. ${s}`));
  lines.push('');

  lines.push('BEKLENEN / GERÇEKLEŞEN');
  lines.push(`Beklenen: ${draft.expectedResult}`);
  lines.push(`Gerçekleşen: ${draft.actualResult}`);

  if (draft.missingInformation.length > 0) {
    lines.push('');
    lines.push('DOĞRULANMASI ÖNERİLEN NOKTALAR');
    for (const m of draft.missingInformation) lines.push(`- ${m}`);
  }

  if (draft.technicalEvidenceJson) {
    lines.push('');
    lines.push('TEKNİK KANIT ÖZETİ (MASKELENMİŞ)');
    lines.push(draft.technicalEvidenceJson);
  }

  return lines.join('\n');
}

/** Araç-agnostik yapısal JSON çıktısı (otomasyon / dış entegrasyonlar için). */
export function formatFindingJson(draft: BugDraft): string {
  return JSON.stringify(draft, null, 2);
}

/**
 * Yapısal FindingReport / BugDraft nesnesini deterministik olarak Jira Data Center / Server
 * Wiki Markup formatına çevirir.
 */
export function formatJiraWikiMarkup(draft: BugDraft): string {
  const lines: string[] = [
    `h2. ${escapeWikiInline(draft.title)}`,
    '',
    '||Alan||Değer||',
    `|*Bulgu Türü*|${FINDING_CATEGORY_LABELS[draft.findingCategory]}|`,
    `|*Ortam*|${escapeWikiInline(draft.environmentSummary)}|`,
    `|*Önem Derecesi*|${SEVERITY_LABEL_TR[draft.severity]}|`,
    `|*Ön Triyaj*|${LAYER_LABEL_TR[draft.suspectedLayer]} — ${escapeWikiInline(draft.triageReasoning)}|`,
    `|*Gizlilik*|Yerel PII maskeleme uygulandı (${draft.redactionsApplied} öğe temizlendi)|`,
    '',
  ];

  if (draft.preconditions.length > 0) {
    lines.push('h3. Ön Koşullar');
    for (const p of draft.preconditions) {
      lines.push(`* ${escapeWikiInline(p)}`);
    }
    lines.push('');
  }

  lines.push('h3. Yeniden Üretme Adımları');
  for (const step of draft.stepsToReproduce) {
    lines.push(`# ${escapeWikiInline(step)}`);
  }
  lines.push('');

  lines.push('h3. Beklenen / Gerçekleşen');
  lines.push(`* *Beklenen:* ${escapeWikiInline(draft.expectedResult)}`);
  lines.push(`* *Gerçekleşen:* ${escapeWikiInline(draft.actualResult)}`);

  if (draft.missingInformation.length > 0) {
    lines.push('');
    lines.push('{panel:title=Doğrulanması Önerilen Noktalar}');
    for (const m of draft.missingInformation) {
      lines.push(`* ${escapeWikiInline(m)}`);
    }
    lines.push('{panel}');
  }

  if (draft.technicalEvidenceJson) {
    lines.push('');
    lines.push('{panel:title=Maskelenmiş Teknik Kanıt Özeti}');
    lines.push('{code:json}');
    lines.push(neutralizeWikiMacroClose(draft.technicalEvidenceJson));
    lines.push('{code}');
    lines.push('{panel}');
  }

  return lines.join('\n');
}

/** Jira Cloud Markdown (standart Markdown ile birebir uyumlu — pano/kopyalama için) */
export function formatJiraCloudMarkdown(draft: BugDraft): string {
  return formatStandardMarkdown(draft);
}

/** Atlassian Document Format (ADF v1) düğüm sözleşmeleri (Jira Cloud REST API v3) */
export interface AdfMark {
  type: 'strong' | 'em' | 'code';
}

export interface AdfTextNode {
  type: 'text';
  text: string;
  marks?: AdfMark[];
}

export interface AdfParagraphNode {
  type: 'paragraph';
  content: AdfTextNode[];
}

export interface AdfHeadingNode {
  type: 'heading';
  attrs: { level: 1 | 2 | 3 | 4 | 5 | 6 };
  content: AdfTextNode[];
}

export interface AdfListItemNode {
  type: 'listItem';
  content: AdfParagraphNode[];
}

export interface AdfBulletListNode {
  type: 'bulletList';
  content: AdfListItemNode[];
}

export interface AdfOrderedListNode {
  type: 'orderedList';
  content: AdfListItemNode[];
}

export interface AdfCodeBlockNode {
  type: 'codeBlock';
  attrs?: { language?: string };
  content: AdfTextNode[];
}

export type AdfBlockNode =
  | AdfHeadingNode
  | AdfParagraphNode
  | AdfBulletListNode
  | AdfOrderedListNode
  | AdfCodeBlockNode;

export type AdfNode = AdfBlockNode | AdfListItemNode | AdfTextNode;

export interface AdfDocument {
  version: 1;
  type: 'doc';
  content: AdfBlockNode[];
}

function adfHeading(level: 1 | 2 | 3 | 4 | 5 | 6, text: string): AdfHeadingNode {
  return {
    type: 'heading',
    attrs: { level },
    content: [{ type: 'text', text }],
  };
}

function adfLabeledParagraph(label: string, value: string): AdfParagraphNode | null {
  const clean = value.trim();
  if (!clean) return null;
  return {
    type: 'paragraph',
    content: [
      { type: 'text', text: `${label}: `, marks: [{ type: 'strong' }] },
      { type: 'text', text: clean },
    ],
  };
}

function adfListItems(items: string[]): AdfListItemNode[] {
  const out: AdfListItemNode[] = [];
  for (const raw of items) {
    const clean = raw.trim();
    if (!clean) continue;
    out.push({
      type: 'listItem',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: clean }] }],
    });
  }
  return out;
}

/**
 * Yapısal FindingReport nesnesini deterministik olarak Jira Cloud REST API v3
 * Atlassian Document Format (ADF v1) belgesine dönüştürür.
 *
 * Güvenlik ve şema garantileri:
 * - Tüm kullanıcı/kanıt metinleri düz `text` düğümüdür (Wiki/Markdown/HTML olarak işlenmez).
 * - Jira Cloud ADF doğrulayıcısının reddettiği boş `text: ""` düğümleri veya boş listeler üretilmez.
 */
export function formatJiraCloudAdf(draft: FindingReport): AdfDocument {
  const content: AdfBlockNode[] = [];

  const titleText = flattenLines(draft.title) || 'Bulgu Raporu';
  content.push(adfHeading(2, titleText));

  const metadataEntries: Array<[string, string]> = [
    ['Bulgu Türü', FINDING_CATEGORY_LABELS[draft.findingCategory]],
    ['Ortam', flattenLines(draft.environmentSummary)],
    ['Önem Derecesi', SEVERITY_LABEL_TR[draft.severity]],
    ['Şüpheli Katman', LAYER_LABEL_TR[draft.suspectedLayer]],
    ['Gizlilik', `Yerel PII maskeleme uygulandı (${draft.redactionsApplied} öğe temizlendi)`],
  ];
  const metadataItems: AdfListItemNode[] = [];
  for (const [label, value] of metadataEntries) {
    const para = adfLabeledParagraph(label, value);
    if (para) metadataItems.push({ type: 'listItem', content: [para] });
  }
  if (metadataItems.length > 0) {
    content.push({ type: 'bulletList', content: metadataItems });
  }

  const preconditionItems = adfListItems(draft.preconditions);
  if (preconditionItems.length > 0) {
    content.push(adfHeading(3, 'Ön Koşullar'));
    content.push({ type: 'bulletList', content: preconditionItems });
  }

  const stepItems = adfListItems(draft.stepsToReproduce);
  if (stepItems.length > 0) {
    content.push(adfHeading(3, 'Yeniden Üretme Adımları'));
    content.push({ type: 'orderedList', content: stepItems });
  }

  const expectedPara = adfLabeledParagraph('Beklenen', draft.expectedResult);
  const actualPara = adfLabeledParagraph('Gerçekleşen', draft.actualResult);
  if (expectedPara || actualPara) {
    content.push(adfHeading(3, 'Beklenen ve Gerçekleşen Sonuç'));
    if (expectedPara) content.push(expectedPara);
    if (actualPara) content.push(actualPara);
  }

  const triageDetail = draft.triageReasoning.trim();
  const triageText = triageDetail
    ? `${LAYER_LABEL_TR[draft.suspectedLayer]} — ${triageDetail}`
    : LAYER_LABEL_TR[draft.suspectedLayer];
  content.push(adfHeading(3, 'Triyaj Analizi'));
  content.push({
    type: 'paragraph',
    content: [{ type: 'text', text: triageText }],
  });

  const missingItems = adfListItems(draft.missingInformation);
  if (missingItems.length > 0) {
    content.push(adfHeading(3, 'Eksik Bilgiler'));
    content.push({ type: 'bulletList', content: missingItems });
  }

  if (draft.technicalEvidenceJson && draft.technicalEvidenceJson.trim().length > 0) {
    content.push(adfHeading(3, 'Maskelenmiş Teknik Kanıt Özeti'));
    content.push({
      type: 'codeBlock',
      attrs: { language: 'json' },
      content: [{ type: 'text', text: draft.technicalEvidenceJson }],
    });
  }

  return {
    version: 1,
    type: 'doc',
    content,
  };
}
