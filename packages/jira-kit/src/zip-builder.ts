import { strToU8, zipSync } from 'fflate';
import type { EvidenceBundle } from '@qa-copilot/core';
import type { RedactionReport } from '@qa-copilot/redaction';
import {
  formatFindingJson,
  formatJiraWikiMarkup,
  formatPlainText,
  formatStandardMarkdown,
} from './formatters.js';
import type { BugDraft } from './schemas.js';

function decodeBase64DataUrl(dataUrl: string): Uint8Array | null {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return null;
  const base64 = dataUrl.slice(commaIdx + 1);
  if (!base64) return null;

  if (typeof atob === 'function') {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }

  return null;
}

export interface CreateEvidenceZipOptions {
  /** Opsiyonel Jira Data Center Wiki Markup dosyasını da arşive ekle (varsayılan: true) */
  includeJiraArtifacts?: boolean;
}

/**
 * Maskelenmiş kanıt paketini araç-agnostik çekirdek bulgu dosyalarıyla
 * (finding-report.md, finding-report.txt, finding-report.json, görsel, loglar, denetim özeti)
 * tarayıcı/Node uyumlu .zip arşivi olarak paketler.
 */
export function createEvidenceZip(
  sanitizedBundle: EvidenceBundle,
  draft: BugDraft,
  report: RedactionReport,
  options: CreateEvidenceZipOptions = {},
): Uint8Array {
  const includeJira = options.includeJiraArtifacts !== false;

  const entries: Record<string, Uint8Array> = {
    'finding-report.md': strToU8(formatStandardMarkdown(draft)),
    'finding-report.txt': strToU8(formatPlainText(draft)),
    'finding-report.json': strToU8(formatFindingJson(draft)),
    'redaction-audit.json': strToU8(JSON.stringify(report, null, 2)),
    'evidence-bundle-redacted.json': strToU8(
      JSON.stringify(
        {
          ...sanitizedBundle,
          files: sanitizedBundle.files.map(({ dataUrl: _omit, ...rest }) => rest),
        },
        null,
        2,
      ),
    ),
  };

  if (includeJira) {
    entries['jira-wiki-markup.txt'] = strToU8(formatJiraWikiMarkup(draft));
  }

  if (sanitizedBundle.networkErrors.length > 0) {
    entries['network-errors-redacted.json'] = strToU8(
      JSON.stringify(sanitizedBundle.networkErrors, null, 2),
    );
  }

  if (sanitizedBundle.consoleErrors.length > 0) {
    const logText = sanitizedBundle.consoleErrors
      .map((c) => `[${c.timestamp}] [${c.level.toUpperCase()}] ${c.message}${c.stack ? `\n${c.stack}` : ''}`)
      .join('\n\n');
    entries['console-logs-redacted.txt'] = strToU8(logText);
  }

  let shotIdx = 0;
  for (const file of sanitizedBundle.files) {
    if (file.kind === 'screenshot' && file.dataUrl) {
      const bytes = decodeBase64DataUrl(file.dataUrl);
      if (bytes) {
        shotIdx++;
        entries[`screenshot-redacted-${shotIdx}.png`] = bytes;
      }
    } else if (file.contentText) {
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
      entries[`attachments/${safeName}`] = strToU8(file.contentText);
    }
  }

  return zipSync(entries, { level: 6 });
}
