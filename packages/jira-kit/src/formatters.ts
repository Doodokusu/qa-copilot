import { FINDING_CATEGORY_LABELS } from '@qa-copilot/core';
import type { BugDraft } from './schemas.js';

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

/**
 * Araç-agnostik standart Markdown bulgu raporu (GitHub Issues, Linear, Azure DevOps,
 * Notion, Slack/Teams veya genel raporlama için).
 */
export function formatStandardMarkdown(draft: BugDraft): string {
  const lines: string[] = [
    `## ${draft.title}`,
    '',
    `- **Bulgu Türü:** ${FINDING_CATEGORY_LABELS[draft.findingCategory]}`,
    `- **Ortam:** ${draft.environmentSummary}`,
    `- **Önem Derecesi:** ${SEVERITY_LABEL_TR[draft.severity]}`,
    `- **Ön Triyaj:** ${LAYER_LABEL_TR[draft.suspectedLayer]} — ${draft.triageReasoning}`,
    `- **Gizlilik:** Yerel PII maskeleme uygulandı (${draft.redactionsApplied} öğe temizlendi)`,
    '',
  ];

  if (draft.preconditions.length > 0) {
    lines.push('### Ön Koşullar');
    for (const p of draft.preconditions) {
      lines.push(`- ${p}`);
    }
    lines.push('');
  }

  lines.push('### Yeniden Üretme Adımları');
  draft.stepsToReproduce.forEach((step, idx) => {
    lines.push(`${idx + 1}. ${step}`);
  });
  lines.push('');

  lines.push('### Beklenen / Gerçekleşen');
  lines.push(`- **Beklenen:** ${draft.expectedResult}`);
  lines.push(`- **Gerçekleşen:** ${draft.actualResult}`);

  if (draft.missingInformation.length > 0) {
    lines.push('');
    lines.push('> **Doğrulanması Önerilen Noktalar:**');
    for (const m of draft.missingInformation) {
      lines.push(`> - ${m}`);
    }
  }

  if (draft.technicalEvidenceJson) {
    lines.push('');
    lines.push('### Maskelenmiş Teknik Kanıt Özeti');
    lines.push('```json');
    lines.push(draft.technicalEvidenceJson);
    lines.push('```');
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
    `h2. ${draft.title}`,
    '',
    '||Alan||Değer||',
    `|*Bulgu Türü*|${FINDING_CATEGORY_LABELS[draft.findingCategory]}|`,
    `|*Ortam*|${draft.environmentSummary}|`,
    `|*Önem Derecesi*|${SEVERITY_LABEL_TR[draft.severity]}|`,
    `|*Ön Triyaj*|${LAYER_LABEL_TR[draft.suspectedLayer]} — ${draft.triageReasoning}|`,
    `|*Gizlilik*|Yerel PII maskeleme uygulandı (${draft.redactionsApplied} öğe temizlendi)|`,
    '',
  ];

  if (draft.preconditions.length > 0) {
    lines.push('h3. Ön Koşullar');
    for (const p of draft.preconditions) {
      lines.push(`* ${p}`);
    }
    lines.push('');
  }

  lines.push('h3. Yeniden Üretme Adımları');
  for (const step of draft.stepsToReproduce) {
    lines.push(`# ${step}`);
  }
  lines.push('');

  lines.push('h3. Beklenen / Gerçekleşen');
  lines.push(`* *Beklenen:* ${draft.expectedResult}`);
  lines.push(`* *Gerçekleşen:* ${draft.actualResult}`);

  if (draft.missingInformation.length > 0) {
    lines.push('');
    lines.push('{panel:title=Doğrulanması Önerilen Noktalar}');
    for (const m of draft.missingInformation) {
      lines.push(`* ${m}`);
    }
    lines.push('{panel}');
  }

  if (draft.technicalEvidenceJson) {
    lines.push('');
    lines.push('{panel:title=Maskelenmiş Teknik Kanıt Özeti}');
    lines.push('{code:json}');
    lines.push(draft.technicalEvidenceJson);
    lines.push('{code}');
    lines.push('{panel}');
  }

  return lines.join('\n');
}

/** Jira Cloud Markdown (standart Markdown ile birebir uyumlu) */
export function formatJiraCloudMarkdown(draft: BugDraft): string {
  return formatStandardMarkdown(draft);
}
