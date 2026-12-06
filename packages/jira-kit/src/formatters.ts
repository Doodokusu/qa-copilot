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

/** Jira açıklamasında önem: kısaltma (S1–S4) olmadan, herkesin anlayacağı sözcük. */
const SEVERITY_PLAIN_TR: Record<BugDraft['severity'], string> = {
  critical: 'Kritik',
  high: 'Yüksek',
  medium: 'Orta',
  low: 'Düşük',
};

/** Jira açıklamasında olası kaynak: "Frontend/Backend" gibi terimler yerine sade karşılık. */
const LAYER_PLAIN_TR: Record<BugDraft['suspectedLayer'], string> = {
  frontend: 'Arayüz (tarayıcıda çalışan kod)',
  backend: 'Sunucu veya API',
  mobile: 'Mobil uygulama',
  data: 'Veri',
  unknown: 'Henüz belli değil',
};

const TRIAGE_NOTE = 'Yakalanan kanıta dayalı ilk tahmindir; kesin neden değildir.';

/** Ortam satırının parçaları: ortamın kök adresi (base URL), sayfa adresi ve tarayıcı/cihaz bilgisi. */
export interface EnvironmentParts {
  baseUrl?: string;
  pageUrl?: string;
  details: string;
}

/**
 * `environmentSummary` ("Chrome 131 · macOS 15 · 1440×900 · https://alan/yol") satırını ayırır. Adres
 * varsa kök adresi (`origin`) ayrıca verilir: geliştirici hatanın hangi ortamda (test/staging) olduğunu
 * ilk bakışta görür. Kimlik bilgisi içeren adresten kök adres üretilmez.
 */
export function splitEnvironmentSummary(summary: string): EnvironmentParts {
  const flat = flattenLines(summary);
  const match = /https?:\/\/[^\s·]+/i.exec(flat);
  if (!match) return { details: flat };
  const pageUrl = match[0];
  const details = flat
    .replace(pageUrl, '')
    .split('·')
    .map((part) => part.trim())
    .filter(Boolean)
    .join(' · ');
  let baseUrl: string | undefined;
  try {
    const parsed = new URL(pageUrl);
    if (!parsed.username && !parsed.password) baseUrl = parsed.origin;
  } catch {
    baseUrl = undefined;
  }
  const onlyRoot = baseUrl !== undefined && (pageUrl === baseUrl || pageUrl === `${baseUrl}/`);
  return {
    ...(baseUrl ? { baseUrl } : {}),
    ...(onlyRoot ? {} : { pageUrl }),
    details,
  };
}

/** Biçimden bağımsız Jira açıklama bölümleri: tablo yok; bağlam bilgisi (ortam, ön değerlendirme) en altta. */
interface JiraDescriptionModel {
  title: string;
  facts: Array<[string, string]>;
  preconditions: string[];
  steps: string[];
  expected: string;
  actual: string;
  checks: string[];
  technicalJson?: string;
  environment: Array<[string, string]>;
  triage: Array<[string, string]>;
  privacyNote: string;
}

function nonEmpty(items: string[]): string[] {
  return items.map((item) => item.trim()).filter((item) => item.length > 0);
}

function buildJiraDescriptionModel(draft: BugDraft): JiraDescriptionModel {
  const env = splitEnvironmentSummary(draft.environmentSummary);
  const environment: Array<[string, string]> = [];
  if (env.baseUrl) environment.push(['Ortam adresi', env.baseUrl]);
  if (env.pageUrl) environment.push(['Sayfa', env.pageUrl]);
  if (env.details) environment.push(['Tarayıcı ve cihaz', env.details]);

  const triage: Array<[string, string]> = [['Olası kaynak', LAYER_PLAIN_TR[draft.suspectedLayer]]];
  const reasoning = flattenLines(draft.triageReasoning);
  if (reasoning) triage.push(['Neden', reasoning]);

  const technical = draft.technicalEvidenceJson?.trim() ? draft.technicalEvidenceJson : undefined;
  return {
    title: flattenLines(draft.title) || 'Bulgu kaydı',
    facts: [
      ['Bulgu türü', FINDING_CATEGORY_LABELS[draft.findingCategory]],
      ['Önem', SEVERITY_PLAIN_TR[draft.severity]],
    ],
    preconditions: nonEmpty(draft.preconditions),
    steps: nonEmpty(draft.stepsToReproduce),
    expected: draft.expectedResult.trim(),
    actual: draft.actualResult.trim(),
    checks: nonEmpty(draft.missingInformation),
    ...(technical ? { technicalJson: technical } : {}),
    environment,
    triage,
    privacyNote:
      draft.redactionsApplied > 0
        ? `Gizlilik: ${draft.redactionsApplied} kişisel bilgi paylaşılmadan önce gizlendi.`
        : 'Gizlilik: Paylaşılan metinde gizlenecek kişisel bilgi bulunmadı.',
  };
}

/** Jira açıklamasındaki bölüm başlıkları (tek yerde: Wiki, Cloud Markdown ve ADF aynı sözcükleri kullanır). */
export const JIRA_SECTION_TITLES = {
  preconditions: 'Ön koşullar',
  steps: 'Tekrarlama adımları',
  expected: 'Beklenen sonuç',
  actual: 'Gerçekleşen sonuç',
  checks: 'Doğrulanması önerilen noktalar',
  technical: 'Teknik kanıt (kişisel veriler gizlendi)',
  environment: 'Ortam',
  triage: 'Ön değerlendirme',
} as const;

/**
 * Yapısal FindingReport / BugDraft nesnesini deterministik olarak Jira Data Center / Server
 * Wiki Markup formatına çevirir. Düzen: kısa bilgiler → adımlar → beklenen/gerçekleşen → doğrulama
 * noktaları → teknik kanıt → (ayraç) ortam ve ön değerlendirme. Tablo kullanılmaz.
 */
export function formatJiraWikiMarkup(draft: BugDraft): string {
  const m = buildJiraDescriptionModel(draft);
  const t = JIRA_SECTION_TITLES;
  const lines: string[] = [`h2. ${escapeWikiInline(m.title)}`, ''];
  for (const [label, value] of m.facts) lines.push(`* *${label}:* ${escapeWikiInline(value)}`);
  lines.push('');

  if (m.preconditions.length > 0) {
    lines.push(`h3. ${t.preconditions}`);
    for (const p of m.preconditions) lines.push(`* ${escapeWikiInline(p)}`);
    lines.push('');
  }

  lines.push(`h3. ${t.steps}`);
  for (const step of m.steps) lines.push(`# ${escapeWikiInline(step)}`);
  lines.push('');

  lines.push(`h3. ${t.expected}`, escapeWikiInline(m.expected), '');
  lines.push(`h3. ${t.actual}`, escapeWikiInline(m.actual), '');

  if (m.checks.length > 0) {
    lines.push(`h3. ${t.checks}`);
    for (const c of m.checks) lines.push(`* ${escapeWikiInline(c)}`);
    lines.push('');
  }

  if (m.technicalJson) {
    lines.push(`h3. ${t.technical}`, '{code:json}', neutralizeWikiMacroClose(m.technicalJson), '{code}', '');
  }

  lines.push('----', '');
  if (m.environment.length > 0) {
    lines.push(`h3. ${t.environment}`);
    for (const [label, value] of m.environment) lines.push(`* *${label}:* ${escapeWikiInline(value)}`);
    lines.push('');
  }
  lines.push(`h3. ${t.triage}`);
  for (const [label, value] of m.triage) lines.push(`* *${label}:* ${escapeWikiInline(value)}`);
  lines.push(`_${TRIAGE_NOTE}_`, '', `_${m.privacyNote}_`);

  return lines.join('\n');
}

/**
 * Jira Cloud'a elle yapıştırmak için Markdown: Data Center Wiki çıktısıyla aynı düzen ve sözcükler
 * (tablo yok; ortam ve ön değerlendirme en altta). Genel Markdown raporu `formatStandardMarkdown`'dır.
 */
export function formatJiraCloudMarkdown(draft: BugDraft): string {
  const m = buildJiraDescriptionModel(draft);
  const t = JIRA_SECTION_TITLES;
  const lines: string[] = [`## ${escapeMarkdownInline(m.title)}`, ''];
  for (const [label, value] of m.facts) lines.push(`- **${label}:** ${escapeMarkdownInline(value)}`);
  lines.push('');

  if (m.preconditions.length > 0) {
    lines.push(`### ${t.preconditions}`);
    for (const p of m.preconditions) lines.push(`- ${escapeMarkdownInline(p)}`);
    lines.push('');
  }

  lines.push(`### ${t.steps}`);
  m.steps.forEach((step, idx) => lines.push(`${idx + 1}. ${escapeMarkdownInline(step)}`));
  lines.push('');

  lines.push(`### ${t.expected}`, escapeMarkdownInline(m.expected), '');
  lines.push(`### ${t.actual}`, escapeMarkdownInline(m.actual), '');

  if (m.checks.length > 0) {
    lines.push(`### ${t.checks}`);
    for (const c of m.checks) lines.push(`- ${escapeMarkdownInline(c)}`);
    lines.push('');
  }

  if (m.technicalJson) {
    const fence = markdownFence(m.technicalJson);
    lines.push(`### ${t.technical}`, `${fence}json`, m.technicalJson, fence, '');
  }

  lines.push('---', '');
  if (m.environment.length > 0) {
    lines.push(`### ${t.environment}`);
    for (const [label, value] of m.environment) lines.push(`- **${label}:** ${escapeMarkdownInline(value)}`);
    lines.push('');
  }
  lines.push(`### ${t.triage}`);
  for (const [label, value] of m.triage) lines.push(`- **${label}:** ${escapeMarkdownInline(value)}`);
  lines.push('', `_${TRIAGE_NOTE}_`, '', `_${escapeMarkdownInline(m.privacyNote)}_`);

  return lines.join('\n');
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

function pushLabeledList(content: AdfBlockNode[], entries: Array<[string, string]>): void {
  const items: AdfListItemNode[] = [];
  for (const [label, value] of entries) {
    const para = adfLabeledParagraph(label, flattenLines(value));
    if (para) items.push({ type: 'listItem', content: [para] });
  }
  if (items.length > 0) content.push({ type: 'bulletList', content: items });
}

/** İtalik açıklama satırı (ön değerlendirme notu, gizlilik). */
function adfNote(text: string): AdfParagraphNode {
  return { type: 'paragraph', content: [{ type: 'text', text, marks: [{ type: 'em' }] }] };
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
  const m = buildJiraDescriptionModel(draft);
  const t = JIRA_SECTION_TITLES;
  const content: AdfBlockNode[] = [];

  content.push(adfHeading(2, m.title));
  pushLabeledList(content, m.facts);

  const preconditionItems = adfListItems(m.preconditions);
  if (preconditionItems.length > 0) {
    content.push(adfHeading(3, t.preconditions));
    content.push({ type: 'bulletList', content: preconditionItems });
  }

  const stepItems = adfListItems(m.steps);
  if (stepItems.length > 0) {
    content.push(adfHeading(3, t.steps));
    content.push({ type: 'orderedList', content: stepItems });
  }

  for (const [title, text] of [
    [t.expected, m.expected],
    [t.actual, m.actual],
  ] as const) {
    const clean = flattenLines(text);
    if (!clean) continue;
    content.push(adfHeading(3, title));
    content.push({ type: 'paragraph', content: [{ type: 'text', text: clean }] });
  }

  const checkItems = adfListItems(m.checks);
  if (checkItems.length > 0) {
    content.push(adfHeading(3, t.checks));
    content.push({ type: 'bulletList', content: checkItems });
  }

  if (m.technicalJson) {
    content.push(adfHeading(3, t.technical));
    content.push({
      type: 'codeBlock',
      attrs: { language: 'json' },
      content: [{ type: 'text', text: m.technicalJson }],
    });
  }

  // Bağlam bilgisi en altta: ortam (kök adres dahil) ve ön değerlendirme
  if (m.environment.length > 0) {
    content.push(adfHeading(3, t.environment));
    pushLabeledList(content, m.environment);
  }
  content.push(adfHeading(3, t.triage));
  pushLabeledList(content, m.triage);
  content.push(adfNote(TRIAGE_NOTE));
  content.push(adfNote(m.privacyNote));

  return {
    version: 1,
    type: 'doc',
    content,
  };
}
