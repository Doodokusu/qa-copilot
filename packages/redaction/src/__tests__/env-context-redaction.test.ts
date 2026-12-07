import { describe, expect, it } from 'vitest';
import { EvidenceBundleSchema } from '@qa-copilot/core';
import { redactEvidenceBundle } from '../index.js';

describe('redactEvidenceBundle — DOM context fields (pageTitle, moduleName, dialogTitle)', () => {
  it('pozitif: pageTitle, moduleName ve dialogTitle içindeki TCKN ve e-posta maskelenir', () => {
    const bundle = EvidenceBundleSchema.parse({
      id: 'b-redact-1',
      channel: 'web',
      createdAt: '2026-12-07T12:00:00Z',
      environment: {
        platform: 'web',
        pageTitle: 'Müşteri ahmet@firma.com Paneli',
        moduleName: 'Kimlik 10000000146 Doğrulama',
        dialogTitle: 'İletişim mehmet.yilmaz@example.org',
      },
      steps: [],
      consoleErrors: [],
      networkErrors: [],
      files: [],
      redactionsApplied: 0,
    });

    const { sanitized, report } = redactEvidenceBundle(bundle);
    expect(sanitized.environment.pageTitle).not.toContain('ahmet@firma.com');
    expect(sanitized.environment.moduleName).not.toContain('10000000146');
    expect(sanitized.environment.dialogTitle).not.toContain('mehmet.yilmaz@example.org');
    expect(report.totalRedactions).toBeGreaterThanOrEqual(3);
  });

  it('negatif: masum sipariş numarası ve olağan modül/diyalog adları yanlışlıkla maskelenmez', () => {
    const bundle = EvidenceBundleSchema.parse({
      id: 'b-redact-2',
      channel: 'web',
      createdAt: '2026-12-07T12:00:00Z',
      environment: {
        platform: 'web',
        pageTitle: 'Sipariş Yönetimi',
        moduleName: 'Sipariş 98765432100 Onayları',
        dialogTitle: 'Ödeme Yöntemi Seçimi',
      },
      steps: [],
      consoleErrors: [],
      networkErrors: [],
      files: [],
      redactionsApplied: 0,
    });

    const { sanitized, report } = redactEvidenceBundle(bundle);
    expect(sanitized.environment.pageTitle).toBe('Sipariş Yönetimi');
    expect(sanitized.environment.moduleName).toBe('Sipariş 98765432100 Onayları');
    expect(sanitized.environment.dialogTitle).toBe('Ödeme Yöntemi Seçimi');
    expect(report.totalRedactions).toBe(0);
  });
});
