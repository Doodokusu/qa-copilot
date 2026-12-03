import { strToU8, zipSync } from 'fflate';
import type { EvidenceBundle } from '@qa-copilot/core';
import { redactText, type RedactionReport } from '@qa-copilot/redaction';
import { imageExtensionFromDataUrl, stripImageMetadata } from './image-metadata.js';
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

/** Yol ayracı, `..` ve özel karakterleri temizler; boş kalırsa 'attachment' döner. */
function safeAttachmentName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? '';
  const cleaned = base.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/^\.+/, '');
  return cleaned.length > 0 ? cleaned : 'attachment';
}

/** Aynı ad zaten varsa uzantıdan önce -2, -3 … ekler (sessiz ezme yok). */
function uniqueEntryName(existing: Record<string, unknown>, path: string): string {
  if (!(path in existing)) return path;
  const dot = path.lastIndexOf('.');
  const hasExt = dot > path.lastIndexOf('/');
  const stem = hasExt ? path.slice(0, dot) : path;
  const ext = hasExt ? path.slice(dot) : '';
  for (let n = 2; ; n++) {
    const candidate = `${stem}-${n}${ext}`;
    if (!(candidate in existing)) return candidate;
  }
}

/**
 * Maskelenmiş kanıt paketini araç-agnostik çekirdek bulgu dosyalarıyla
 * (finding-report.md, finding-report.txt, finding-report.json, görsel, loglar, denetim özeti)
 * tarayıcı/Node uyumlu .zip arşivi olarak paketler.
 *
 * SON KAPI: arşive giren her metin dosyası yeniden `redactText`'ten geçer (idempotent; zaten
 * maskeli içerik değişmez). Ham veri yanlışlıkla verilse bile sızmaz; ek maskeleme sayısı
 * `redaction-audit.json` içinde `finalGateRedactions` olarak raporlanır. Görsellerin EXIF/metin
 * metadata'sı silinir; piksel içeriği maskeleme yakalama katmanının (blur) sorumluluğundadır.
 */
export function createEvidenceZip(
  sanitizedBundle: EvidenceBundle,
  draft: BugDraft,
  report: RedactionReport,
  options: CreateEvidenceZipOptions = {},
): Uint8Array {
  const includeJira = options.includeJiraArtifacts !== false;
  let finalGateRedactions = 0;

  const text = (content: string): Uint8Array => {
    const gated = redactText(content);
    finalGateRedactions += gated.report.totalRedactions;
    return strToU8(gated.sanitized);
  };

  const entries: Record<string, Uint8Array> = {
    'finding-report.md': text(formatStandardMarkdown(draft)),
    'finding-report.txt': text(formatPlainText(draft)),
    'finding-report.json': text(formatFindingJson(draft)),
    'evidence-bundle-redacted.json': text(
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
    entries['jira-wiki-markup.txt'] = text(formatJiraWikiMarkup(draft));
  }

  if (sanitizedBundle.networkErrors.length > 0) {
    entries['network-errors-redacted.json'] = text(JSON.stringify(sanitizedBundle.networkErrors, null, 2));
  }

  if (sanitizedBundle.consoleErrors.length > 0) {
    const logText = sanitizedBundle.consoleErrors
      .map((c) => `[${c.timestamp}] [${c.level.toUpperCase()}] ${c.message}${c.stack ? `\n${c.stack}` : ''}`)
      .join('\n\n');
    entries['console-logs-redacted.txt'] = text(logText);
  }

  let shotIdx = 0;
  for (const file of sanitizedBundle.files) {
    if (file.kind === 'screenshot' && file.dataUrl) {
      const bytes = decodeBase64DataUrl(file.dataUrl);
      if (bytes) {
        shotIdx++;
        const ext = imageExtensionFromDataUrl(file.dataUrl);
        entries[uniqueEntryName(entries, `screenshot-redacted-${shotIdx}.${ext}`)] = stripImageMetadata(bytes);
      }
    } else if (file.contentText) {
      entries[uniqueEntryName(entries, `attachments/${safeAttachmentName(file.name)}`)] = text(file.contentText);
    }
  }

  // Denetim özeti en sonda yazılır: son kapının ek maskeleme sayısını içerir
  entries['redaction-audit.json'] = strToU8(JSON.stringify({ ...report, finalGateRedactions }, null, 2));

  return zipSync(entries, { level: 6 });
}
