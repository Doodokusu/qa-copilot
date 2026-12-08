import { afterEach, describe, expect, it, vi } from 'vitest';
import { createSampleEvidenceBundle } from '@qa-copilot/ui';
import { LLM_KEY_REQUIRED_CODE } from '@qa-copilot/ui/llm-runtime';
import { createWebHostBridge } from '../web-bridge.js';

const syntheticKey = (tag: string): string => ['dummy', 'web', tag].join('-');

function openAiJsonResponse(content: unknown, status = 200): Response {
  return new Response(
    JSON.stringify({
      choices: [{ message: { content: JSON.stringify(content) } }],
    }),
    { status, headers: { 'Content-Type': 'application/json' } },
  );
}

const VALID_DRAFT_JSON = {
  title: '[WEB] Örnek taslak başlığı',
  findingCategory: 'functional',
  severity: 'high',
  suspectedLayer: 'backend',
  triageReasoning: 'Sunucu 500 yanıtı döndü.',
  preconditions: ['Kullanıcı sepete gider.'],
  stepsToReproduce: ['Kupon kodu uygular.', 'Hata görünür.'],
  expectedResult: 'İndirim uygulanır.',
  actualResult: '500 hatası alındı.',
  missingInformation: [],
  evidenceRefs: ['error-1'],
};

const VALID_SUMMARY_JSON = {
  charterTitle: 'Kupon akışı keşif testi',
  summary: 'Ödeme öncesi kupon akışı doğrulandı.',
  bugsCapturedCount: 1,
  coveredAreas: ['Sepet kupon doğrulama'],
  risksAndQuestions: ['Hata mesajı net değil.'],
  suggestedEdgeCases: ['Boş kupon girişi'],
};

describe('createWebHostBridge — hedefe bağlı oturum AI anahtarı', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('varsayılan adresin eşdeğer biçimleri ve model değişikliği oturum anahtarını yeniden kullanır', async () => {
    const fetchCalls: Array<{ url: string; auth: string | null }> = [];
    const fetchSpy = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      fetchCalls.push({ url: String(input), auth: headers.get('Authorization') });
      const body = typeof init?.body === 'string' ? init.body : '';
      if (body.includes('Keşif') || body.includes('charterTitle')) {
        return openAiJsonResponse(VALID_SUMMARY_JSON);
      }
      return openAiJsonResponse(VALID_DRAFT_JSON);
    });
    vi.stubGlobal('fetch', fetchSpy);

    const bridge = createWebHostBridge();
    const llm = bridge.llm!;
    const bundle = createSampleEvidenceBundle();
    const keyA = syntheticKey('A');

    // Boş adresle bağlantı testi anahtarı etkin etkinleştirir
    const testRes = await llm.testConnection({ provider: 'openai', model: 'gpt-4o-mini' }, keyA);
    expect(testRes.ok).toBe(true);

    // Eşdeğer biçimler ve farklı model adı eşleşir
    await expect(llm.hasSessionApiKey({ provider: 'openai' })).resolves.toBe(true);
    await expect(
      llm.hasSessionApiKey({ provider: 'openai', endpoint: 'https://api.openai.com/v1/chat/completions/' }),
    ).resolves.toBe(true);

    const retest = await llm.testConnection({
      provider: 'openai',
      endpoint: 'https://api.openai.com/v1',
      model: 'gpt-4.1',
    });
    expect(retest.ok).toBe(true);

    const draft = await llm.generateDraft({
      provider: 'openai',
      endpoint: 'https://api.openai.com/v1/',
      model: 'gpt-4.1',
      bundle,
      tone: 'technical',
    });
    expect(draft.usedFallback).toBe(false);

    const summary = await llm.summarizeSession({
      provider: 'openai',
      endpoint: 'https://api.openai.com/v1/chat/completions',
      model: 'gpt-4.1',
      charterTitle: 'Kupon testi',
      bundles: [bundle],
    });
    expect(summary.usedFallback).toBe(false);

    expect(fetchCalls).toHaveLength(4);
    for (const call of fetchCalls) {
      expect(call.url).toBe('https://api.openai.com/v1/chat/completions');
      expect(call.auth).toBe(`Bearer ${keyA}`);
    }
  });

  it('farklı sağlayıcı, host, port, yol veya sorgu parametresinde LLM_KEY_REQUIRED döner ve dış istek sayısı sıfırdır', async () => {
    const fetchSpy = vi.fn(async () => openAiJsonResponse(VALID_DRAFT_JSON));
    vi.stubGlobal('fetch', fetchSpy);

    const bridge = createWebHostBridge();
    const llm = bridge.llm!;
    const bundle = createSampleEvidenceBundle();

    await llm.testConnection(
      { provider: 'openai-compatible', endpoint: 'https://llm.example.test:8443/team-a/v1?tenant=alpha', model: 'm1' },
      syntheticKey('team-a'),
    );
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    fetchSpy.mockClear();

    const mismatchedTargets = [
      { provider: 'anthropic' as const, endpoint: 'https://api.anthropic.com' },
      { provider: 'openai-compatible' as const, endpoint: 'https://other.example.test:8443/team-a/v1?tenant=alpha' },
      { provider: 'openai-compatible' as const, endpoint: 'https://llm.example.test:9443/team-a/v1?tenant=alpha' },
      { provider: 'openai-compatible' as const, endpoint: 'https://llm.example.test:8443/team-b/v1?tenant=alpha' },
      { provider: 'openai-compatible' as const, endpoint: 'https://llm.example.test:8443/team-a/v1?tenant=beta' },
    ];

    for (const target of mismatchedTargets) {
      await expect(llm.hasSessionApiKey(target)).resolves.toBe(false);
      const t = await llm.testConnection(target);
      expect(t.ok).toBe(false);
      expect(t.code).toBe(LLM_KEY_REQUIRED_CODE);

      await expect(
        llm.generateDraft({ ...target, bundle, tone: 'standard' }),
      ).rejects.toMatchObject({ code: LLM_KEY_REQUIRED_CODE });

      await expect(
        llm.summarizeSession({ ...target, charterTitle: 'Test', bundles: [bundle] }),
      ).rejects.toMatchObject({ code: LLM_KEY_REQUIRED_CODE });
    }

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('Mock, BYO-Chat ve Ollama anahtarsız çalışır ve doğrulanmış bulut anahtarını devralmaz', async () => {
    const seenHeaders: Array<string | null> = [];
    const fetchSpy = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      seenHeaders.push(new Headers(init?.headers).get('Authorization'));
      return openAiJsonResponse(VALID_DRAFT_JSON);
    });
    vi.stubGlobal('fetch', fetchSpy);

    const bridge = createWebHostBridge();
    const llm = bridge.llm!;
    const bundle = createSampleEvidenceBundle();

    await llm.testConnection({ provider: 'openai' }, syntheticKey('openai-cloud'));
    fetchSpy.mockClear();
    seenHeaders.length = 0;

    // Mock ve BYO-Chat tamamen çevrimdışı
    const mockRes = await llm.generateDraft({ provider: 'mock', bundle, tone: 'standard' });
    expect(mockRes.providerId).toBe('mock');
    expect(fetchSpy).not.toHaveBeenCalled();

    const byoTest = await llm.testConnection({ provider: 'byo-chat' });
    expect(byoTest.ok).toBe(true);
    expect(fetchSpy).not.toHaveBeenCalled();

    // Ollama yerel istekte önceki OpenAI anahtarını başlığa koymaz
    const ollamaDraft = await llm.generateDraft({
      provider: 'ollama',
      endpoint: 'http://localhost:11434',
      model: 'llama3.2',
      bundle,
      tone: 'standard',
    });
    expect(ollamaDraft.usedFallback).toBe(false);
    expect(seenHeaders).toEqual([null]);
  });

  it('başarısız B testi A kaydını korur; gecikmiş A testi B kaydını ezemez veya temizlenmiş anahtarı geri getiremez', async () => {
    const targetA = { provider: 'openai' as const };
    const targetB = { provider: 'anthropic' as const, endpoint: 'https://api.anthropic.com' };
    const authHeaders: Array<string | null> = [];

    let releaseDelayedA!: () => void;
    const delayedAGate = new Promise<void>((resolve) => {
      releaseDelayedA = resolve;
    });
    let nextAResponseDelayed = false;

    const fetchSpy = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const headers = new Headers(init?.headers);
      authHeaders.push(headers.get('Authorization') ?? headers.get('x-api-key'));

      if (url.includes('anthropic')) {
        if (headers.get('x-api-key') === syntheticKey('B-bad')) {
          return new Response(JSON.stringify({ error: 'unauthorized' }), { status: 401 });
        }
        return new Response(
          JSON.stringify({ content: [{ text: JSON.stringify(VALID_DRAFT_JSON) }] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      if (nextAResponseDelayed) {
        await delayedAGate;
      }
      return openAiJsonResponse(VALID_DRAFT_JSON);
    });
    vi.stubGlobal('fetch', fetchSpy);

    const bridge = createWebHostBridge();
    const llm = bridge.llm!;

    // 1. A doğrulandı
    expect((await llm.testConnection(targetA, syntheticKey('A1'))).ok).toBe(true);
    expect(await llm.hasSessionApiKey(targetA)).toBe(true);

    // 2. B başarısız -> A korunur
    const badB = await llm.testConnection(targetB, syntheticKey('B-bad'));
    expect(badB.ok).toBe(false);
    expect(await llm.hasSessionApiKey(targetA)).toBe(true);
    expect(await llm.hasSessionApiKey(targetB)).toBe(false);

    // 3. A gecikmeli başlarken B başarılı olursa, gecikmiş A B'yi ezemez
    nextAResponseDelayed = true;
    const pendingA = llm.testConnection(targetA, syntheticKey('A-stale'));
    const passB = await llm.testConnection(targetB, syntheticKey('B-good'));
    expect(passB.ok).toBe(true);

    releaseDelayedA();
    const resA = await pendingA;
    expect(resA.ok).toBe(false);
    expect(await llm.hasSessionApiKey(targetB)).toBe(true);
    expect(await llm.hasSessionApiKey(targetA)).toBe(false);

    // 4. Sayfa yenilemesini simüle eden yeni köprü örneği anahtar bulamaz
    const reloadedBridge = createWebHostBridge();
    await expect(reloadedBridge.llm!.hasSessionApiKey(targetB)).resolves.toBe(false);
    await expect(reloadedBridge.llm!.hasSessionApiKey(targetA)).resolves.toBe(false);
  });
});
