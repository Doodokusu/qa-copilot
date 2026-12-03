import { describe, expect, it } from 'vitest';
import type { EvidenceBundle } from '@qa-copilot/core';
import { MockLlmProvider, ResilientLlmClient, type LlmProvider, type SummarizeSessionRequest } from '../index.js';

// Sentetik sırlar parçalı üretilir (gitleaks yanlış pozitifini önlemek için)
const GH_TOKEN = ['ghp_', 'abcdefghijklmnopqrstuvwxyz0123456789'].join('');

function rawBundle(): EvidenceBundle {
  return {
    id: 'b-1',
    createdAt: '2026-12-03T18:00:00.000Z',
    channel: 'web',
    environment: {
      platform: 'web',
      browser: 'Chrome 131',
      url: 'https://shop.test.internal/checkout?token=SECRET123456789&coupon=KAMPANYA50',
    },
    userNote: 'ahmet@test.internal ile denedim',
    steps: [],
    networkErrors: [
      {
        id: 'n1',
        timestamp: '14:20:07',
        method: 'POST',
        url: `https://shop.test.internal/api/cart/coupon?api_key=${GH_TOKEN}`,
        status: 500,
      },
    ],
    consoleErrors: [],
    files: [],
    noiseFilteredCount: 0,
  };
}

/** Sağlayıcıya ulaşan isteği yakalayan sahte sağlayıcı. */
class CapturingProvider extends MockLlmProvider {
  captured: SummarizeSessionRequest | undefined;
  override async summarizeSession(req: SummarizeSessionRequest) {
    this.captured = req;
    return super.summarizeSession(req);
  }
}

describe('ResilientLlmClient.summarizeSessionFromRaw — oturum özeti de maskelenir', () => {
  it('pozitif: sağlayıcıya giden bundle, not ve charter başlığında sıfır sızıntı', async () => {
    const provider = new CapturingProvider();
    const client = new ResilientLlmClient(provider);

    await client.summarizeSessionFromRaw(
      `Sepet testi (${GH_TOKEN})`,
      [rawBundle()],
      ['Müşteri TCKN 10000000146, mail ali@test.internal'],
    );

    const sent = JSON.stringify(provider.captured);
    expect(sent).not.toContain(GH_TOKEN);
    expect(sent).not.toContain('SECRET123456789');
    expect(sent).not.toContain('ahmet@test.internal');
    expect(sent).not.toContain('ali@test.internal');
    expect(sent).not.toContain('10000000146');
    expect(provider.captured?.sanitized).toBe(true);
  });

  it('negatif: masum iş verisi (kupon, alan adı, durum kodu) korunur', async () => {
    const provider = new CapturingProvider();
    await new ResilientLlmClient(provider).summarizeSessionFromRaw('Sepet testi', [rawBundle()], ['KAMPANYA50 denendi']);

    const sent = JSON.stringify(provider.captured);
    expect(sent).toContain('KAMPANYA50');
    expect(sent).toContain('shop.test.internal');
    expect(sent).toContain('Sepet testi');
  });

  it('orijinal bundle nesnesi mutasyona uğramaz', async () => {
    const bundle = rawBundle();
    await new ResilientLlmClient(new CapturingProvider()).summarizeSessionFromRaw('x', [bundle], []);
    expect(bundle.userNote).toContain('ahmet@test.internal');
  });

  it('sağlayıcı hata verirse Mock özetine düşer ve usedFallback işaretlenir', async () => {
    const failing: LlmProvider = {
      ...new MockLlmProvider(),
      id: 'anthropic',
      generateBugDraft: () => Promise.reject(new Error('503')),
      summarizeSession: () => Promise.reject(new Error('503')),
      healthCheck: () => Promise.resolve({ ok: false, providerId: 'anthropic', message: 'x' }),
    };
    const result = await new ResilientLlmClient(failing).summarizeSessionFromRaw('Oturum', [rawBundle()], []);
    expect(result.usedFallback).toBe(true);
    expect(result.report.charterTitle).toBe('Oturum');
  });
});
