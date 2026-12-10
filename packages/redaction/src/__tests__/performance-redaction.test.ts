import { describe, expect, it } from 'vitest';
import type { EvidenceBundle } from '@qa-copilot/core';
import { redactEvidenceBundle } from '../index.js';

const bundle = (performance: EvidenceBundle['performance']): EvidenceBundle => ({
  id: 'b', createdAt: '2026-12-10T10:00:00.000Z', channel: 'web', environment: { platform: 'web' },
  steps: [], networkErrors: [], consoleErrors: [], files: [], noiseFilteredCount: 0,
  ...(performance ? { performance } : {}),
});

describe('performans kanıtı maskelemesi (docs/15)', () => {
  it('pozitif: sayfa ve yavaş istek adresindeki e-posta, belirteç ve TCKN maskelenir', () => {
    const { sanitized } = redactEvidenceBundle(bundle({
      pages: [{ id: 'page-1', url: 'https://shop.test/hesap?email=ali@example.com&token=abc123secret', capturedAt: '2026-12-10T10:00:00.000Z', lcpMs: 4800, lcpElement: 'img#avatar-ali@example.com' }],
      slowRequests: [{ id: 'r1', method: 'GET', url: 'https://shop.test/api/musteri/10000000146?x=1', durationMs: 6100, timestamp: '2026-12-10T10:00:00.000Z' }],
      stepWaits: [{ stepId: 's1', waitMs: 6300, requestCount: 1, slowestRequestId: 'r1' }],
    }));
    const text = JSON.stringify(sanitized.performance);
    expect(text).not.toContain('ali@example.com');
    expect(text).not.toContain('abc123secret');
    expect(text).not.toContain('10000000146');
    // Sayısal ölçümler değişmez
    expect(sanitized.performance?.pages[0]?.lcpMs).toBe(4800);
    expect(sanitized.performance?.stepWaits[0]?.waitMs).toBe(6300);
  });

  it('negatif: 11 haneli sipariş numarası (TCKN değil) ve masum adres olduğu gibi kalır', () => {
    const { sanitized } = redactEvidenceBundle(bundle({
      pages: [{ id: 'page-1', url: 'https://shop.test/siparis/12345678901', capturedAt: '2026-12-10T10:00:00.000Z', lcpElement: 'main#icerik' }],
      slowRequests: [{ id: 'r1', method: 'POST', url: 'https://shop.test/api/odeme', durationMs: 6100, timestamp: '2026-12-10T10:00:00.000Z' }],
      stepWaits: [],
    }));
    expect(sanitized.performance?.pages[0]?.url).toBe('https://shop.test/siparis/12345678901');
    expect(sanitized.performance?.pages[0]?.lcpElement).toBe('main#icerik');
    expect(sanitized.performance?.slowRequests[0]?.url).toBe('https://shop.test/api/odeme');
  });

  it('performans alanı olmayan paket değişmeden kalır', () => {
    expect(redactEvidenceBundle(bundle(undefined)).sanitized).not.toHaveProperty('performance');
  });
});
