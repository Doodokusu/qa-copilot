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
 * Yapısal BugDraft nesnesini deterministik olarak Jira Data Center / Server
 * Wiki Markup formatına çevirir.
 */
export function formatJiraWikiMarkup(draft: BugDraft): string {
  const lines: string[] = [
    `h2. ${draft.title}`,
    '',
    '||Alan||Değer||',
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

/**
 * Yapısal BugDraft nesnesini deterministik olarak Jira Cloud Markdown formatına çevirir.
 */
export function formatJiraCloudMarkdown(draft: BugDraft): string {
  const lines: string[] = [
    `## ${draft.title}`,
    '',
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
