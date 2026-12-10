import type { EvidenceBundle } from '@qa-copilot/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  resolveLlmEndpointForPermission,
  runLlmConnectionTest,
  runLlmDraftGeneration,
  runLlmSessionSummary,
} from '../llm-runtime.js';

afterEach(() => {
  vi.unstubAllGlobals();
});

const PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const FAKE_KEY = ['unit', 'test', 'llm', 'key'].join('-');

function bundle(): EvidenceBundle {
  return {
    id: 'b-rt-1',
    createdAt: '2026-12-04T10:00:00Z',
    channel: 'web',
    environment: { platform: 'web', browser: 'Chrome 131' },
    userNote: 'Kupon denendi',
    steps: [],
    networkErrors: [],
    consoleErrors: [],
    files: [{ id: 'f1', name: 'ekran.png', mimeType: 'image/png', sizeBytes: 68, kind: 'screenshot', dataUrl: PNG }],
    noiseFilteredCount: 0,
  };
}

/** Ağa çıkan gerçek istek gövdelerini yakalar; yanıt geçersiz olduğundan istemci yerel taslağa düşer. */
function stubFetch() {
  const bodies: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: unknown, init?: { body?: unknown }) => {
      bodies.push(String(init?.body ?? ''));
      return new Response('{}', { status: 500 });
    }),
  );
  return bodies;
}

describe('runLlmDraftGeneration — ağa çıkan istekte ekran görüntüsü', () => {
  const base = {
    provider: 'openai-compatible' as const,
    endpoint: 'https://llm.example.test/v1',
    model: 'test-model',
    bundle: bundle(),
    tone: 'standard' as const,
  };

  it('varsayılan: istek gövdesinde hiçbir görsel yoktur', async () => {
    const bodies = stubFetch();
    await runLlmDraftGeneration(base, FAKE_KEY);
    expect(bodies.length).toBeGreaterThan(0);
    for (const body of bodies) {
      expect(body).not.toContain('image_url');
      expect(body).not.toContain('base64');
    }
  });

  it('includeScreenshots:true ile görsel istekte bulunur', async () => {
    const bodies = stubFetch();
    await runLlmDraftGeneration({ ...base, includeScreenshots: true }, FAKE_KEY);
    expect(bodies.some((b) => b.includes('image_url'))).toBe(true);
  });

  it('includeScreenshots yalnızca true değeriyle açılır (truthy kaçışı yok)', async () => {
    const bodies = stubFetch();
    await runLlmDraftGeneration({ ...base, includeScreenshots: 'evet' as unknown as boolean }, FAKE_KEY);
    for (const body of bodies) expect(body).not.toContain('image_url');
  });
});

describe('runLlmDraftGeneration — testçinin seçtiği ana ağ hatası ağa çıkan isteme ulaşır', () => {
  it('seçilen kayıt dar bütçede de istek gövdesinde ve odak yönergesinde yer alır', async () => {
    const dense = bundle();
    dense.files = [];
    dense.networkErrors = [
      ...Array.from({ length: 29 }, (_, i) => ({
        id: `n${i + 1}`,
        timestamp: '10:00:00',
        method: 'GET',
        // URL bütçede kısaltılmayan bir alan: 29 uzun adres varsayılan 12.000 karakteri aşar
        url: `https://shop.test/api/catalog/recommendations?slot=${'urun-onerisi-'.repeat(35)}${i}`,
        status: 404,
      })),
      { id: 'n30', timestamp: '10:00:40', method: 'POST', url: 'https://shop.test/api/payment/authorize', status: 503 },
    ];
    const req = {
      provider: 'openai-compatible' as const,
      endpoint: 'https://llm.example.test/v1',
      model: 'test-model',
      bundle: dense,
      tone: 'standard' as const,
    };

    const plain = stubFetch();
    await runLlmDraftGeneration(req, FAKE_KEY);
    expect(plain.some((b) => b.includes('/api/payment/authorize'))).toBe(false);

    const pinned = stubFetch();
    await runLlmDraftGeneration({ ...req, primaryNetworkErrorId: 'n30' }, FAKE_KEY);
    expect(pinned.length).toBeGreaterThan(0);
    for (const body of pinned) {
      expect(body).toContain('/api/payment/authorize');
      expect(body).toContain('ana hata olarak seçtiği ağ kaydı');
    }
  });
});

describe('resolveLlmEndpointForPermission — izin penceresi yalnızca güvenli adresler için', () => {
  it('https adresi döner', () => {
    expect(resolveLlmEndpointForPermission('openai-compatible', 'https://llm.example.test/v1')).toBe(
      'https://llm.example.test/v1',
    );
  });

  it('düz http yalnızca loopback için döner; uzak sunucu için null', () => {
    expect(resolveLlmEndpointForPermission('ollama', 'http://localhost:11434')).toBe('http://localhost:11434');
    expect(resolveLlmEndpointForPermission('openai-compatible', 'http://llm.example.test/v1')).toBeNull();
    expect(resolveLlmEndpointForPermission('openai-compatible', 'http://localhost.evil.test')).toBeNull();
    expect(resolveLlmEndpointForPermission('ollama', 'http://[::1]:8080')).toBeNull();
    expect(resolveLlmEndpointForPermission('openai-compatible', 'https://[::1]/v1')).toBeNull();
  });

  it('kimlik bilgisi içeren, yer tutuculu ve çevrimdışı profiller için null', () => {
    expect(resolveLlmEndpointForPermission('openai-compatible', 'https://u:p@llm.example.test')).toBeNull();
    expect(resolveLlmEndpointForPermission('azure-openai', 'https://<kaynak>.openai.azure.com')).toBeNull();
    expect(resolveLlmEndpointForPermission('mock')).toBeNull();
    expect(resolveLlmEndpointForPermission('byo-chat')).toBeNull();
  });
});


describe('runLlmConnectionTest — yapılandırma ve sağlayıcı hataları', () => {
  it('anahtar yok → ağa çıkmadan kind=config ve Türkçe neden', async () => {
    const f = vi.fn();
    vi.stubGlobal('fetch', f);
    const res = await runLlmConnectionTest({ provider: 'openai' }, null);
    expect(res.ok).toBe(false);
    expect(res.kind).toBe('config');
    expect(res.message).toMatch(/anahtar/i);
    expect(f).not.toHaveBeenCalled();
  });

  it('geçersiz (placeholder) adres → ağa çıkmadan kind=config', async () => {
    const f = vi.fn();
    vi.stubGlobal('fetch', f);
    const res = await runLlmConnectionTest({ provider: 'azure-openai', model: 'd' }, FAKE_KEY);
    expect(res.kind).toBe('config');
    expect(f).not.toHaveBeenCalled();
  });

  it('401 → kind=auth; anahtar sonuçta geçmez', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(`bad ${FAKE_KEY}`, { status: 401 })));
    const res = await runLlmConnectionTest(
      { provider: 'openai-compatible', endpoint: 'https://llm.example.test/v1', model: 'm' },
      FAKE_KEY,
    );
    expect(res).toMatchObject({ ok: false, kind: 'auth' });
    expect(JSON.stringify(res)).not.toContain(FAKE_KEY);
  });

  it('200 → ok; Mock sağlayıcı ağ çağrısı yapmadan ok', async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ choices: [{ message: { content: 'OK' } }] }), { status: 200 }));
    vi.stubGlobal('fetch', f);
    const ok = await runLlmConnectionTest(
      { provider: 'openai-compatible', endpoint: 'https://llm.example.test/v1', model: 'm' },
      FAKE_KEY,
    );
    expect(ok.ok).toBe(true);
    f.mockClear();
    expect((await runLlmConnectionTest({ provider: 'mock' }, null)).ok).toBe(true);
    expect(f).not.toHaveBeenCalled();
  });
});


describe('LLM istek süresi (timeoutMs) çalışma zamanında uygulanır', () => {
  it('bağlantı testi: kullanıcı süresi sınırlanarak uygulanır; verilmezse yerel sağlayıcıda 120 sn', async () => {
    const spy = vi.spyOn(AbortSignal, 'timeout');
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 200 })));
    const base = { provider: 'openai-compatible' as const, endpoint: 'http://127.0.0.1:1234/v1', model: 'm' };
    await runLlmConnectionTest({ ...base, timeoutMs: 45_000 }, FAKE_KEY);
    expect(spy).toHaveBeenLastCalledWith(45_000);
    await runLlmConnectionTest(base, FAKE_KEY);
    expect(spy).toHaveBeenLastCalledWith(120_000);
    await runLlmConnectionTest({ ...base, timeoutMs: 1 }, FAKE_KEY);
    expect(spy).toHaveBeenLastCalledWith(5_000);
    spy.mockRestore();
  });

  it('taslak üretimi: bulutta varsayılan 30 sn, kullanıcı değeri öncelikli', async () => {
    const spy = vi.spyOn(AbortSignal, 'timeout');
    stubFetch();
    const req = { provider: 'openai-compatible' as const, endpoint: 'https://llm.example.test/v1', model: 'm', bundle: bundle(), tone: 'standard' as const };
    await runLlmDraftGeneration(req, FAKE_KEY);
    expect(spy).toHaveBeenCalledWith(30_000);
    spy.mockClear();
    await runLlmDraftGeneration({ ...req, timeoutMs: 90_000 }, FAKE_KEY);
    expect(spy).toHaveBeenCalledWith(90_000);
    spy.mockRestore();
  });
});

describe('runLlm* — sağlayıcı token kullanımı konağa taşınır (v0.4 T3)', () => {
  const draft = {
    title: 'Kupon uygulanınca toplam güncellenmiyor',
    findingCategory: 'functional',
    severity: 'high',
    suspectedLayer: 'frontend',
    triageReasoning: 'Kupon tıklandı, toplam değişmedi.',
    preconditions: [],
    stepsToReproduce: ['Kuponu uygula.'],
    expectedResult: 'Toplam güncellenir.',
    actualResult: 'Toplam aynı kalır.',
    missingInformation: [],
    evidenceRefs: [],
  };
  const report = {
    charterTitle: 'Kupon',
    summary: 'Kupon denendi.',
    bugsCapturedCount: 1,
    coveredAreas: ['Kupon'],
    risksAndQuestions: [],
    suggestedEdgeCases: [],
  };
  function ollamaReply(content: unknown) {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json({
          choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(content) } }],
          usage: { prompt_tokens: 812, completion_tokens: 205 },
        }),
      ),
    );
  }

  it('taslak yanıtı ölçülen kullanımı ve yerel tahmini taşır; mesajlaşma serileştirmesinden sağ çıkar', async () => {
    ollamaReply(draft);
    const res = await runLlmDraftGeneration({ provider: 'ollama', bundle: bundle(), tone: 'technical' }, null);
    const overWire = JSON.parse(JSON.stringify(res)) as typeof res;
    expect(overWire.usedFallback).toBe(false);
    expect(overWire.usage).toEqual({ status: 'measured', inputTokens: 812, outputTokens: 205, attempts: 1, finishReason: 'stop' });
    expect(overWire.estimatedTokens).toBeGreaterThan(0);
  });

  it('oturum özeti yanıtı da kullanımı taşır', async () => {
    ollamaReply(report);
    const res = await runLlmSessionSummary({ provider: 'ollama', charterTitle: 'Kupon', bundles: [bundle()] }, null);
    expect(res.usage).toMatchObject({ status: 'measured', inputTokens: 812, outputTokens: 205 });
  });
});
