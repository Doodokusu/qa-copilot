import { unzipSync, strFromU8 } from 'fflate';
import { describe, expect, it } from 'vitest';
import type { EvidenceBundle } from '@qa-copilot/core';
import { redactEvidenceBundle } from '@qa-copilot/redaction';
import {
  buildDraftFromBundle,
  createEvidenceZip,
  formatJiraCloudMarkdown,
  formatJiraWikiMarkup,
} from '../index.js';

function createSampleBundle(): EvidenceBundle {
  return {
    id: 'b-jira-1',
    createdAt: '2026-12-03T18:30:00.000Z',
    channel: 'web',
    environment: {
      platform: 'web',
      browser: 'Chrome 131',
      os: 'macOS 15',
      url: 'https://shop.test.internal/checkout',
    },
    userNote: 'KAMPANYA50 uygulayınca sepet toplamı değişmedi (ahmet@test.internal)',
    steps: [
      { id: 's1', timestamp: '14:20:03', action: 'input', label: 'Kupon alanına "KAMPANYA50" girildi' },
      { id: 's2', timestamp: '14:20:06', action: 'click', label: '"Kuponu Uygula" butonuna tıklandı' },
    ],
    networkErrors: [
      {
        id: 'n1',
        timestamp: '14:20:07',
        method: 'POST',
        url: 'https://shop.test.internal/api/cart/coupon',
        status: 500,
        durationMs: 412,
        requestHeaders: { Authorization: 'Bearer sample-value-for-test' },
        responseBody: '{"error":"NullPointerException","traceId":"tr-991a"}',
      },
    ],
    consoleErrors: [
      {
        id: 'c1',
        timestamp: '14:20:07',
        level: 'error',
        message: 'TypeError: Cannot read properties of undefined',
        source: 'checkout.bundle.js',
      },
    ],
    files: [
      {
        id: 'f1',
        name: 'screenshot.png',
        mimeType: 'image/png',
        sizeBytes: 68,
        kind: 'screenshot',
        dataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
      },
    ],
    noiseFilteredCount: 38,
  };
}

describe('@qa-copilot/jira-kit — Taslak, Formatter ve .zip Paketi', () => {
  it('maskelenmiş paketten deterministik Jira Data Center Wiki Markup ve Cloud Markdown üretir (0 PII sızıntısı)', () => {
    const { sanitized, report } = redactEvidenceBundle(createSampleBundle());
    const draft = buildDraftFromBundle(sanitized, report);
    const wiki = formatJiraWikiMarkup(draft);
    const md = formatJiraCloudMarkdown(draft);

    expect(draft.suspectedLayer).toBe('backend');
    expect(draft.severity).toBe('high');

    // Jira Data Center Wiki sözdizimi
    expect(wiki).toContain('h2. [WEB] POST /api/cart/coupon HTTP 500 hatası');
    expect(wiki).toContain('||Alan||Değer||');
    expect(wiki).toContain('h3. Yeniden Üretme Adımları');
    expect(wiki).toContain('# Kupon alanına "KAMPANYA50" girildi');
    expect(wiki).toContain('{code:json}');
    expect(wiki).toContain('{panel}');

    // Jira Cloud Markdown sözdizimi
    expect(md).toContain('## [WEB] POST /api/cart/coupon HTTP 500 hatası');
    expect(md).toContain('1. Kupon alanına "KAMPANYA50" girildi');
    expect(md).toContain('```json');

    // Sıfır PII sızıntısı
    expect(wiki).not.toContain('ahmet@test.internal');
    expect(wiki).not.toContain('sample-value-for-test');
    expect(wiki).toContain('[REDACTED:EMAIL_1]');
    expect(wiki).toContain('[REDACTED:HEADER_SECRET_1]');
  });

  it('geçerli ve açılabilir maskelenmiş .zip kanıt paketi oluşturur', () => {
    const { sanitized, report } = redactEvidenceBundle(createSampleBundle());
    const draft = buildDraftFromBundle(sanitized, report);
    const zipBytes = createEvidenceZip(sanitized, draft, report);

    const unzipped = unzipSync(zipBytes);
    const names = Object.keys(unzipped);

    expect(names).toContain('bug-report-jira-wiki.txt');
    expect(names).toContain('bug-report-cloud.md');
    expect(names).toContain('redaction-audit.json');
    expect(names).toContain('network-errors-redacted.json');
    expect(names).toContain('console-logs-redacted.txt');
    expect(names).toContain('screenshot-redacted-1.png');

    const wikiInside = strFromU8(unzipped['bug-report-jira-wiki.txt']!);
    expect(wikiInside).not.toContain('ahmet@test.internal');
    expect(wikiInside).toContain('[REDACTED:EMAIL_1]');
  });
});
