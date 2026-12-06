import { describe, expect, it, vi } from 'vitest';
import type { EvidenceBundle } from '@qa-copilot/core';
import {
  AnthropicMessagesProvider,
  AwsBedrockProvider,
  AzureOpenAiProvider,
  GeminiApiProvider,
  LlmTruncatedOutputError,
  MockLlmProvider,
  OpenAiCompatibleProvider,
  ResilientLlmClient,
  VertexAiProvider,
  buildCopyableByoChatPrompt,
  extractFirstBalancedJson,
  fetchWithResilience,
  parseByoChatResponse,
  parseJsonBugDraft,
  parseJsonSessionReport,
  parseRetryAfterMs,
  sanitizeBugDraftOutput,
  sanitizeSessionReportOutput,
  type FetchLike,
} from '../index.js';

// Sentetik sırlar gitleaks yanlış pozitifini önlemek için parçalı üretilir
const SYNTH_JWT = [
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9',
  'eyJzdWIiOiJ0ZXN0LXVzZXIifQ',
  'syntheticSigValueForUnitTest123456',
].join('.');
const SYNTH_BEARER = ['Bearer ', 'tok_unit_val_', '11223344', 'aabb'].join('');
const SYNTH_GH = ['ghp_', 'unitTestTokenValue1234567890abcd'].join('');

function makeBundle(): EvidenceBundle {
  return {
    id: 'b-res-1',
    createdAt: '2026-12-03T19:00:00.000Z',
    channel: 'web',
    environment: { platform: 'web', browser: 'Chrome 131', os: 'macOS 15', url: 'https://shop.test/checkout' },
    userNote: 'Müşteri ahmet@kurum.internal ve 10000000146 ile kupon KAMPANYA50 denedi',
    steps: [{ id: 's1', timestamp: '14:20:03', action: 'click', label: 'Kuponu Uygula' }],
    networkErrors: [
      {
        id: 'n1',
        timestamp: '14:20:07',
        method: 'POST',
        url: 'https://shop.test/api/cart/coupon',
        status: 500,
        requestHeaders: { Authorization: SYNTH_BEARER },
      },
    ],
    consoleErrors: [{ id: 'c1', timestamp: '14:20:08', level: 'error', message: 'TypeError: total null' }],
    files: [],
    noiseFilteredCount: 3,
  };
}

const VALID_DRAFT = {
  title: '[WEB] POST /api/cart/coupon HTTP 500 hatası',
  severity: 'high' as const,
  suspectedLayer: 'backend' as const,
  triageReasoning: 'POST /api/cart/coupon 500 döndü (n1).',
  environmentSummary: 'Chrome 131 · macOS 15',
  preconditions: ['Sepette ürün vardır.'],
  stepsToReproduce: ['Kuponu Uygula düğmesine tıkla.'],
  expectedResult: 'İndirim uygulanmalıdır.',
  actualResult: 'Sunucu 500 döndü.',
  missingInformation: [],
  evidenceRefs: ['n1'],
  redactionsApplied: 0,
};

const VALID_SESSION = {
  charterTitle: 'Ödeme Akışı Smoke',
  summary: 'Kupon ve sepet akışı incelendi.',
  coveredAreas: ['/checkout'],
  bugsCapturedCount: 1,
  risksAndQuestions: ['3DS dönüş süresi kontrol edilmeli'],
  suggestedEdgeCases: ['Çift tıklama'],
};

describe('json-guard — extractFirstBalancedJson & BYO-Chat Sertleştirmesi (Madde 5.6)', () => {
  it('markdown çitleri, başta/sonda {not json} ve string içi kaçışlı süslü parantezleri doğru ayrıştırır', () => {
    const payload = {
      ...VALID_DRAFT,
      title: 'Hata: {code} bloğunda \\"}\\" karakteri ve C:\\\\',
      actualResult: 'Yanıtta "}" ile ```json``` geçti',
    };
    const messyResponse = [
      'Merhaba! Not: {not json}',
      '```json',
      JSON.stringify(payload, null, 2),
      '```',
      'Ek açıklama: { burası: geçersiz } ve {"ikinci": true}',
    ].join('\n');

    const extracted = extractFirstBalancedJson(messyResponse);
    const parsedObj = JSON.parse(extracted) as { title: string };
    expect(parsedObj.title).toBe(payload.title);

    const draft = parseJsonBugDraft(messyResponse);
    expect(draft.title).toBe(payload.title);
    expect(draft.actualResult).toBe(payload.actualResult);
  });

  it('baştaki kapanmamış { karakterinden sonra gelen ilk geçerli dengeli JSON nesnesini yakalar', () => {
    const raw = 'Ön not { kapanmadı ama asıl yanıt: ' + JSON.stringify(VALID_DRAFT) + ' {son: bozuk}';
    const draft = parseJsonBugDraft(raw);
    expect(draft.title).toBe(VALID_DRAFT.title);
  });

  it('negatif: kesilmiş JSON veya yalnızca geçersiz süslü parantez içeren metinde hata fırlatır', () => {
    expect(() => extractFirstBalancedJson('{"title": "yarım kaldı')).toThrow();
    expect(() => extractFirstBalancedJson('{not: valid, json}')).toThrow();
    expect(() => extractFirstBalancedJson('Sadece düz metin')).toThrow();
  });

  it('parseJsonSessionReport markdown çitli ve ekstra süslü parantezli oturum özetini ayrıştırır', () => {
    const raw = `Özet:\n\`\`\`json\n${JSON.stringify(VALID_SESSION)}\n\`\`\`\nNot: {ek: geçersiz}`;
    const report = parseJsonSessionReport(raw);
    expect(report.charterTitle).toBe('Ödeme Akışı Smoke');
    expect(report.bugsCapturedCount).toBe(1);
  });

  it('parseByoChatResponse tüm metin alanlarında ve technicalEvidenceJson içinde PII maskeler, masum veriyi korur', () => {
    const leakyDraft = {
      ...VALID_DRAFT,
      title: 'ahmet@kurum.internal için sipariş 10000000147 hatası',
      triageReasoning: `TCKN 10000000146 ve ${SYNTH_BEARER} görüldü`,
      environmentSummary: 'Chrome · kullanıcı ali@kurum.internal',
      preconditions: ['Kupon KAMPANYA50 ve kart 4111-1111-1111-1111 hazır'],
      stepsToReproduce: [`Token ${SYNTH_JWT} ile istek gönder`],
      expectedResult: 'veli@kurum.internal yönlendirilmeli',
      actualResult: `Hata: ${SYNTH_GH} ve IBAN TR330006100519786457841326`,
      technicalEvidenceJson: JSON.stringify({
        headers: { Authorization: SYNTH_BEARER, Cookie: 'sid=super_secret_cookie_99' },
        customerTckn: '10000000146',
        orderNo: '10000000147',
      }),
      missingInformation: ['İletişim +90 532 987 65 43 doğrulanmalı'],
    };

    const wrapped = `İşte yanıtınız {not json}:\n\`\`\`json\n${JSON.stringify(leakyDraft)}\n\`\`\`\n{trailing}`;
    const safe = parseByoChatResponse(wrapped, { sentEvidenceIds: ['n1'], redactionsCount: 0, environmentSummary: '' });
    const serialized = JSON.stringify(safe);

    expect(serialized).not.toContain('ahmet@kurum.internal');
    expect(serialized).not.toContain('ali@kurum.internal');
    expect(serialized).not.toContain('veli@kurum.internal');
    expect(serialized).not.toContain('10000000146');
    expect(serialized).not.toContain('4111-1111-1111-1111');
    expect(serialized).not.toContain('TR330006100519786457841326');
    expect(serialized).not.toContain('532 987 65 43');
    expect(serialized).not.toContain(SYNTH_JWT);
    expect(serialized).not.toContain(SYNTH_GH);
    expect(serialized).not.toContain('tok_unit_val_');
    expect(serialized).not.toContain('super_secret_cookie_99');

    // Negatif kontrol: masum sipariş numarası ve kupon kodu korunur
    expect(safe.title).toContain('10000000147');
    expect(safe.preconditions[0]).toContain('KAMPANYA50');
    expect(safe.technicalEvidenceJson).toContain('10000000147');
    expect(() => JSON.parse(safe.technicalEvidenceJson!)).not.toThrow();
  });
});

describe('Madde 5.1 — evidenceRefs Kesişimi, redactionsApplied Ezme & SessionReport Temizliği', () => {
  it('sanitizeBugDraftOutput halüsinasyon evidenceRefs IDlerini ayıklar, tekilleştirir ve redactionsApplied sayısını ezer', () => {
    const bundle = makeBundle();
    const badDraft = {
      ...VALID_DRAFT,
      actualResult: 'Kullanıcı leak@kurum.internal ve 10000000146 hatası (CUST-998877)',
      evidenceRefs: ['n1', 'net-999', 'step-fake-1', 'n1', 's1', 'c1', 'ghost-id'],
      redactionsApplied: 0,
    };

    const sanitized = sanitizeBugDraftOutput(
      { ...badDraft, findingCategory: 'functional' },
      bundle,
      { totalRedactions: 7, byCategory: { EMAIL: 7 }, findings: [] },
      {
        customRules: [{ name: 'Müşteri No', pattern: 'CUST-\\d{6}', placeholderPrefix: 'CUST_ID' }],
      },
    );

    expect(sanitized.evidenceRefs).toEqual(['n1', 's1', 'c1']);
    expect(sanitized.redactionsApplied).toBe(7);
    expect(sanitized.actualResult).not.toContain('leak@kurum.internal');
    expect(sanitized.actualResult).not.toContain('10000000146');
    expect(sanitized.actualResult).not.toContain('CUST-998877');
    expect(sanitized.actualResult).toContain('[REDACTED:CUST_ID_1]');
  });

  it('ResilientLlmClient.generateFromRawBundle LLM çıktısındaki halüsinasyon ID, sahte redaction sayısı ve PII sızıntısını düzeltir', async () => {
    const badLlmJson = JSON.stringify({
      ...VALID_DRAFT,
      actualResult: `Sızan TCKN 10000000146 ve mail sizinti@kurum.internal (${SYNTH_JWT})`,
      evidenceRefs: ['n1', 'fake-net-404', 'n1'],
      redactionsApplied: 0,
    });

    const fetchMock = vi.fn<FetchLike>(async () =>
      new Response(JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content: badLlmJson } }] }), {
        status: 200,
      }),
    );

    const provider = new AzureOpenAiProvider({
      endpoint: 'https://kurum.openai.azure.com',
      deploymentName: 'gpt-4o',
      apiKey: 'dummy',
      fetchImpl: fetchMock,
      retryBaseDelayMs: 0,
    });

    const result = await new ResilientLlmClient(provider).generateFromRawBundle(makeBundle());
    expect(result.usedFallback).toBe(false);
    expect(result.draft.evidenceRefs).toEqual(['n1']);
    expect(result.draft.redactionsApplied).toBeGreaterThanOrEqual(3);
    expect(result.draft.actualResult).not.toContain('10000000146');
    expect(result.draft.actualResult).not.toContain('sizinti@kurum.internal');
    expect(result.draft.actualResult).not.toContain(SYNTH_JWT);
  });

  it('sanitizeBugDraftOutput allowedIds verilince pakette olsa bile modele gönderilmeyen kimliği ayıklar', () => {
    const draft = sanitizeBugDraftOutput(
      { ...VALID_DRAFT, findingCategory: 'functional', evidenceRefs: ['n1', 's1', 'c1'] },
      makeBundle(),
      { totalRedactions: 0, byCategory: {}, findings: [] },
      undefined,
      new Set(['n1', 's1']),
    );
    expect(draft.evidenceRefs).toEqual(['n1', 's1']);
  });

  it('ResilientLlmClient: model bütçede elenen (gönderilmeyen) kaydı referans verirse ayıklanır', async () => {
    const dense = makeBundle();
    dense.networkErrors = Array.from({ length: 30 }, (_, i) => ({
      id: `n${i + 1}`,
      timestamp: '14:20:07',
      method: 'GET',
      url: `https://shop.test/api/catalog/${'x'.repeat(80)}/${i}`,
      status: i === 29 ? 503 : 404,
    }));
    const llmJson = JSON.stringify({ ...VALID_DRAFT, evidenceRefs: ['n1', 'n30', 'c1'] });
    const provider = new AzureOpenAiProvider({
      endpoint: 'https://kurum.openai.azure.com',
      deploymentName: 'gpt-4o',
      apiKey: 'dummy',
      fetchImpl: vi.fn<FetchLike>(async () =>
        new Response(JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content: llmJson } }] }), { status: 200 }),
      ),
      retryBaseDelayMs: 0,
    });
    const client = new ResilientLlmClient(provider);

    const plain = await client.generateFromRawBundle(dense, { maxEvidenceChars: 2500 });
    expect(plain.usedFallback).toBe(false);
    expect(plain.draft.evidenceRefs).toEqual(['n1', 'c1']);

    // Testçi n30'u seçince kayıt gönderilir ve referansı geçerli olur
    const pinned = await client.generateFromRawBundle(dense, { maxEvidenceChars: 2500, primaryNetworkErrorId: 'n30' });
    expect(pinned.draft.evidenceRefs).toEqual(['n1', 'n30', 'c1']);
  });

  it('ResilientLlmClient: yerel yedek taslak (Mock) model çıktısı değildir; kimlikleri tüm paketten kalır', async () => {
    const dense = makeBundle();
    dense.networkErrors = Array.from({ length: 30 }, (_, i) => ({
      id: `n${i + 1}`,
      timestamp: '14:20:07',
      method: 'GET',
      url: `https://shop.test/api/catalog/${'x'.repeat(80)}/${i}`,
      status: 404,
    }));
    const provider = new AzureOpenAiProvider({
      endpoint: 'https://kurum.openai.azure.com',
      deploymentName: 'gpt-4o',
      apiKey: 'dummy',
      fetchImpl: vi.fn<FetchLike>(async () => new Response('busy', { status: 503 })),
      maxRetries: 0,
      retryBaseDelayMs: 0,
    });
    const res = await new ResilientLlmClient(provider).generateFromRawBundle(dense, { maxEvidenceChars: 2500 });
    expect(res.usedFallback).toBe(true);
    expect(res.draft.evidenceRefs).toContain('n30');
  });

  it('ResilientLlmClient: son maskeleme kimliği gizlediyse, başka bir metindeki kaçışlı tırnak onu "görülmüş" saydırmaz', async () => {
    const bundle = makeBundle();
    bundle.networkErrors = [{ ...bundle.networkErrors[0]!, id: 'net-42' }];
    // Konsol mesajı `"net-42` ile bitiyor: JSON'da `\"net-42"` olur ve `"net-42"` alt dizisini içerir
    bundle.consoleErrors = [{ id: 'c1', timestamp: '14:20:08', level: 'error', message: 'kayit "net-42' }];
    const bodies: string[] = [];
    const llmJson = JSON.stringify({ ...VALID_DRAFT, evidenceRefs: ['net-42', 'c1'] });
    const provider = new AzureOpenAiProvider({
      endpoint: 'https://kurum.openai.azure.com',
      deploymentName: 'gpt-4o',
      apiKey: 'dummy',
      fetchImpl: vi.fn<FetchLike>(async (_url, init) => {
        bodies.push(String(init?.body ?? ''));
        return new Response(JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content: llmJson } }] }), { status: 200 });
      }),
      retryBaseDelayMs: 0,
    });
    // Ekip kuralı yalnız kimlik alanını (`"id": "net-42"`) maskeler; konsol metnindeki kaçışlı geçiş eşleşmez
    const res = await new ResilientLlmClient(provider).generateFromRawBundle(bundle, {
      redactionOptions: { customRules: [{ name: 'Kayıt kimliği', pattern: '(?<="id":\\s?")net-42', placeholderPrefix: 'KAYIT' }] },
    });
    expect(bodies.join('\n')).not.toMatch(/\\"id\\":\s?\\"net-42\\"/);
    expect(res.draft.evidenceRefs).toEqual(['c1']);
  });

  it('ResilientLlmClient: Mock sağlayıcısı doğrudan seçiliyse yerel taslak referansları (ekran görüntüsü dahil) kırpılmaz', async () => {
    const bundle = makeBundle();
    bundle.files = [{ id: 'f-shot', name: 'ekran.png', mimeType: 'image/png', sizeBytes: 68, kind: 'screenshot', dataUrl: 'data:image/png;base64,AAAA' }];
    const res = await new ResilientLlmClient(new MockLlmProvider()).generateFromRawBundle(bundle);
    expect(res.usedFallback).toBe(false);
    expect(res.draft.evidenceRefs).toContain('f-shot');
  });

  it('sanitizeSessionReportOutput ve summarizeSessionFromRaw LLM özet cevabındaki PII sızıntısını temizler', async () => {
    const leakySessionJson = `\`\`\`json\n${JSON.stringify({
      charterTitle: 'Test ahmet@kurum.internal',
      summary: `TCKN 10000000146 sızdı, token ${SYNTH_GH}`,
      coveredAreas: ['/checkout', 'musteri@kurum.internal'],
      bugsCapturedCount: 1,
      risksAndQuestions: ['Kart 4111-1111-1111-1111 kontrol'],
      suggestedEdgeCases: [`JWT ${SYNTH_JWT} yenileme`],
    })}\n\`\`\`\n{extra: not json}`;

    const directCleaned = sanitizeSessionReportOutput(parseJsonSessionReport(leakySessionJson));
    expect(JSON.stringify(directCleaned)).not.toContain('10000000146');
    expect(JSON.stringify(directCleaned)).not.toContain('ahmet@kurum.internal');

    const fetchMock = vi.fn<FetchLike>(async () =>
      new Response(
        JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content: leakySessionJson } }] }),
        { status: 200 },
      ),
    );
    const provider = new OpenAiCompatibleProvider({
      providerId: 'openai',
      baseUrl: 'https://api.openai.com/v1',
      model: 'gpt-4.1-mini',
      apiKey: 'dummy',
      fetchImpl: fetchMock,
      retryBaseDelayMs: 0,
    });

    const result = await new ResilientLlmClient(provider).summarizeSessionFromRaw(
      'Oturum',
      [makeBundle()],
      ['Not'],
    );
    expect(result.usedFallback).toBe(false);
    const out = JSON.stringify(result.report);
    expect(out).not.toContain('ahmet@kurum.internal');
    expect(out).not.toContain('musteri@kurum.internal');
    expect(out).not.toContain('10000000146');
    expect(out).not.toContain('4111-1111-1111-1111');
    expect(out).not.toContain(SYNTH_GH);
    expect(out).not.toContain(SYNTH_JWT);
  });
});

describe('Madde 5.2 — fetchWithResilience (Timeout, Retry, Retry-After, Abort) & Truncation', () => {
  it('429 ve 5xx yanıtlarında en fazla maxRetries kez yeniden dener ve başarıda döner', async () => {
    let calls = 0;
    const fetchMock = vi.fn<FetchLike>(async () => {
      calls++;
      if (calls === 1) return new Response('rate limited', { status: 429 });
      if (calls === 2) return new Response('bad gateway', { status: 502 });
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });

    const res = await fetchWithResilience(
      'https://llm.test/v1/chat',
      { method: 'POST' },
      { fetchImpl: fetchMock, maxRetries: 2, retryBaseDelayMs: 0 },
    );

    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('geçici ağ hatasında yeniden dener ve kurtarır', async () => {
    let calls = 0;
    const fetchMock = vi.fn<FetchLike>(async () => {
      calls++;
      if (calls === 1) throw new TypeError('fetch failed');
      return new Response('ok', { status: 200 });
    });

    const res = await fetchWithResilience(
      'https://llm.test/v1/chat',
      { method: 'POST' },
      { fetchImpl: fetchMock, maxRetries: 2, retryBaseDelayMs: 0 },
    );
    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('negatif: 400 / 401 / 403 / 404 / 422 hatalarında ASLA retry yapmaz', async () => {
    for (const status of [400, 401, 403, 404, 422]) {
      const fetchMock = vi.fn<FetchLike>(async () => new Response('client error', { status }));
      const res = await fetchWithResilience(
        'https://llm.test/v1/chat',
        { method: 'POST' },
        { fetchImpl: fetchMock, maxRetries: 2, retryBaseDelayMs: 0 },
      );
      expect(res.status).toBe(status);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    }
  });

  it('parseRetryAfterMs saniye başlığını ms olarak döner ve 5000ms tavanını uygular', () => {
    expect(parseRetryAfterMs(new Response('', { status: 429, headers: { 'Retry-After': '2' } }))).toBe(2000);
    expect(parseRetryAfterMs(new Response('', { status: 429, headers: { 'Retry-After': '60' } }))).toBe(5000);
    expect(parseRetryAfterMs(new Response('', { status: 429 }))).toBeNull();
  });

  it('Retry-After başlığına saygı gösterir (sahte zamanlayıcı ile)', async () => {
    vi.useFakeTimers();
    try {
      let calls = 0;
      const fetchMock = vi.fn<FetchLike>(async () => {
        calls++;
        if (calls === 1) {
          return new Response('slow down', { status: 429, headers: { 'Retry-After': '1' } });
        }
        return new Response('ok', { status: 200 });
      });

      const promise = fetchWithResilience(
        'https://llm.test/v1/chat',
        { method: 'POST' },
        { fetchImpl: fetchMock, maxRetries: 1, retryBaseDelayMs: 0 },
      );

      await vi.advanceTimersByTimeAsync(999);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(10);
      const res = await promise;
      expect(res.status).toBe(200);
      expect(fetchMock).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('kullanıcı AbortController iptalinde ASLA retry yapmaz ve ResilientLlmClient fallbacke düşmeden fırlatır', async () => {
    const controller = new AbortController();
    const fetchMock = vi.fn<FetchLike>((_url, init) => {
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(new DOMException('User cancelled', 'AbortError'));
        });
      });
    });

    const provider = new AzureOpenAiProvider({
      endpoint: 'https://kurum.openai.azure.com',
      deploymentName: 'gpt-4o',
      apiKey: 'dummy',
      fetchImpl: fetchMock,
      maxRetries: 2,
      retryBaseDelayMs: 0,
    });

    const pending = new ResilientLlmClient(provider).generateFromRawBundle(makeBundle(), {
      signal: controller.signal,
    });
    controller.abort();

    await expect(pending).rejects.toThrow(/User cancelled|Abort|iptal/i);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('timeoutMs aşıldığında isteği sonlandırır ve yeniden denemez', async () => {
    const fetchMock = vi.fn<FetchLike>((_url, init) => {
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(init.signal?.reason ?? new DOMException('Timed out', 'TimeoutError'));
        });
      });
    });

    await expect(
      fetchWithResilience(
        'https://llm.test/slow',
        { method: 'POST' },
        { fetchImpl: fetchMock, timeoutMs: 30, maxRetries: 2, retryBaseDelayMs: 0 },
      ),
    ).rejects.toThrow();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('tüm 6 HTTP sağlayıcıda kesilmiş yanıt LlmTruncatedOutputError fırlatır ve fallbackte anlamlı Türkçe sebep üretir', async () => {
    const bundle = makeBundle();
    const cases: Array<{
      name: string;
      expectedReason: string;
      makeProvider: () =>
        | AzureOpenAiProvider
        | OpenAiCompatibleProvider
        | AnthropicMessagesProvider
        | GeminiApiProvider
        | VertexAiProvider
        | AwsBedrockProvider;
    }> = [
      {
        name: 'AzureOpenAi (finish_reason=length)',
        expectedReason: 'length',
        makeProvider: () =>
          new AzureOpenAiProvider({
            endpoint: 'https://kurum.openai.azure.com',
            deploymentName: 'gpt-4o',
            apiKey: 'k',
            retryBaseDelayMs: 0,
            fetchImpl: async () =>
              new Response(
                JSON.stringify({ choices: [{ finish_reason: 'length', message: { content: '{"title":"kesik' } }] }),
                { status: 200 },
              ),
          }),
      },
      {
        name: 'OpenAiCompatible (finish_reason=length)',
        expectedReason: 'length',
        makeProvider: () =>
          new OpenAiCompatibleProvider({
            providerId: 'openai',
            baseUrl: 'https://api.openai.com/v1',
            model: 'gpt-4.1-mini',
            apiKey: 'k',
            retryBaseDelayMs: 0,
            fetchImpl: async () =>
              new Response(
                JSON.stringify({ choices: [{ finish_reason: 'length', message: { content: '{"title":"kesik' } }] }),
                { status: 200 },
              ),
          }),
      },
      {
        name: 'Anthropic (stop_reason=max_tokens)',
        expectedReason: 'max_tokens',
        makeProvider: () =>
          new AnthropicMessagesProvider({
            model: 'claude-sonnet-4-5',
            apiKey: 'k',
            retryBaseDelayMs: 0,
            fetchImpl: async () =>
              new Response(
                JSON.stringify({ stop_reason: 'max_tokens', content: [{ type: 'text', text: '{"title":"kesik' }] }),
                { status: 200 },
              ),
          }),
      },
      {
        name: 'GeminiApi (finishReason=MAX_TOKENS)',
        expectedReason: 'MAX_TOKENS',
        makeProvider: () =>
          new GeminiApiProvider({
            apiKey: 'k',
            retryBaseDelayMs: 0,
            fetchImpl: async () =>
              new Response(
                JSON.stringify({
                  candidates: [{ finishReason: 'MAX_TOKENS', content: { parts: [{ text: '{"title":"kesik' }] } }],
                }),
                { status: 200 },
              ),
          }),
      },
      {
        name: 'VertexAi (finishReason=MAX_TOKENS)',
        expectedReason: 'MAX_TOKENS',
        makeProvider: () =>
          new VertexAiProvider({
            projectId: 'p',
            location: 'europe-west1',
            model: 'gemini-2.5-flash',
            accessToken: 't',
            retryBaseDelayMs: 0,
            fetchImpl: async () =>
              new Response(
                JSON.stringify({
                  candidates: [{ finishReason: 'MAX_TOKENS', content: { parts: [{ text: '{"title":"kesik' }] } }],
                }),
                { status: 200 },
              ),
          }),
      },
      {
        name: 'AwsBedrock (stopReason=max_tokens)',
        expectedReason: 'max_tokens',
        makeProvider: () =>
          new AwsBedrockProvider({
            region: 'eu-central-1',
            modelId: 'anthropic.claude-3-7-sonnet',
            gatewayUrl: 'https://gw.test',
            retryBaseDelayMs: 0,
            fetchImpl: async () =>
              new Response(
                JSON.stringify({
                  stopReason: 'max_tokens',
                  output: { message: { content: [{ text: '{"title":"kesik' }] } },
                }),
                { status: 200 },
              ),
          }),
      },
    ];

    for (const c of cases) {
      const client = new ResilientLlmClient(c.makeProvider());

      // 1. Fallback kapalıyken LlmTruncatedOutputError doğrudan fırlatılmalı
      let caught: unknown;
      try {
        await client.generateFromRawBundle(bundle, { enableFallbackToMock: false });
      } catch (err) {
        caught = err;
      }
      expect(caught, `${c.name} için LlmTruncatedOutputError bekleniyordu`).toBeInstanceOf(
        LlmTruncatedOutputError,
      );
      expect((caught as LlmTruncatedOutputError).code).toBe('LLM_TRUNCATED_OUTPUT');
      expect((caught as LlmTruncatedOutputError).finishReason).toBe(c.expectedReason);

      // 2. Fallback açıkken Mock yedeğine düşüp açıklayıcı Türkçe neden bildirmeli
      const fallbackRes = await client.generateFromRawBundle(bundle);
      expect(fallbackRes.usedFallback).toBe(true);
      expect(fallbackRes.providerId).toBe('mock');
      expect(fallbackRes.fallbackReason).toContain(c.expectedReason);
      expect(fallbackRes.fallbackReason).toContain('kesildi');
    }

    // AWS Bedrock snake_case stop_reason + summarizeSession truncation kontrolü
    const snakeBedrock = new AwsBedrockProvider({
      region: 'eu-central-1',
      modelId: 'anthropic.claude-3-7-sonnet',
      gatewayUrl: 'https://gw.test',
      retryBaseDelayMs: 0,
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            stop_reason: 'max_tokens',
            output: { message: { content: [{ text: '{"charterTitle":"kesik' }] } },
          }),
          { status: 200 },
        ),
    });
    await expect(
      new ResilientLlmClient(snakeBedrock).summarizeSessionFromRaw('Oturum', [bundle], ['Not'], {
        enableFallbackToMock: false,
      }),
    ).rejects.toBeInstanceOf(LlmTruncatedOutputError);
  });

  it('fetchWithResilience varsayılan olarak redirect:"error" gönderir (API anahtarı yönlendirmeyle sızmasın)', async () => {
    let seenRedirect: RequestRedirect | undefined;
    const mockFetch: FetchLike = async (_url, init) => {
      seenRedirect = init?.redirect;
      return new Response('{"ok":true}', { status: 200 });
    };
    const res = await fetchWithResilience(
      'https://llm.example.test/v1/chat/completions',
      { method: 'POST', headers: { 'x-api-key': 'test-key' } },
      { fetchImpl: mockFetch, maxRetries: 0 },
    );
    expect(res.ok).toBe(true);
    expect(seenRedirect).toBe('error');
  });
});

describe('BYO-Chat — kopyalanan istem ve yapıştırılan yanıt aynı kanıt kümesine bağlıdır', () => {
  /** 29 uzun katalog 404'ü + sonda ödeme 503'ü: varsayılan 12.000 karakter bütçeyi aşar. */
  function denseByoBundle(): EvidenceBundle {
    const bundle = makeBundle();
    bundle.userNote = 'Ödeme denendi';
    bundle.networkErrors = [
      ...Array.from({ length: 29 }, (_, i) => ({
        id: `n${i + 1}`,
        timestamp: '14:20:07',
        method: 'GET',
        url: `https://shop.test/api/catalog/recommendations?slot=${'urun-onerisi-'.repeat(35)}${i}`,
        status: 404,
      })),
      { id: 'n30', timestamp: '14:20:40', method: 'POST', url: 'https://shop.test/api/payment/authorize', status: 503 },
    ];
    return bundle;
  }

  it('testçinin seçtiği ana hata kopyalanan isteme girer ve gönderilen kimliklerde yer alır', () => {
    const plain = buildCopyableByoChatPrompt(denseByoBundle());
    expect(plain.fullPrompt).not.toContain('/api/payment/authorize');
    expect(plain.sentEvidenceIds).not.toContain('n30');
    expect(plain.sentEvidenceIds).toContain('s1');

    const pinned = buildCopyableByoChatPrompt(denseByoBundle(), { primaryNetworkErrorId: 'n30' });
    expect(pinned.fullPrompt).toContain('/api/payment/authorize');
    expect(pinned.fullPrompt).toContain('ana hata olarak seçtiği ağ kaydı: "n30"');
    expect(pinned.sentEvidenceIds).toContain('n30');
  });

  it('seçim yokken kopyalanan istem metni değişmez', () => {
    const bundle = makeBundle();
    const before = buildCopyableByoChatPrompt(bundle);
    const unknown = buildCopyableByoChatPrompt(bundle, { primaryNetworkErrorId: 'yok-boyle-kayit' });
    expect(unknown.fullPrompt).toBe(before.fullPrompt);
    expect(before.sentEvidenceIds).toEqual(['s1', 'n1', 'c1']);
  });

  it('son maskeleme ekip kuralıyla kimliği gizlediyse o kimlik gönderilmiş sayılmaz', () => {
    const bundle = makeBundle();
    bundle.networkErrors = [{ ...bundle.networkErrors[0]!, id: 'net-42' }];
    bundle.consoleErrors = [{ id: 'c1', timestamp: '14:20:08', level: 'error', message: 'kayit "net-42' }];
    const res = buildCopyableByoChatPrompt(bundle, {
      redactionOptions: { customRules: [{ name: 'Kayıt kimliği', pattern: '(?<="id":\\s?")net-42', placeholderPrefix: 'KAYIT' }] },
    });
    expect(res.fullPrompt).not.toMatch(/"id":\s?"net-42"/);
    expect(res.sentEvidenceIds).toEqual(['s1', 'c1']);
  });

  it('yapıştırılan yanıtta istemde olmayan, ekran görüntüsü ve uydurma kimlikler ayıklanır; sayı yerelden ezilir', () => {
    const response = JSON.stringify({
      ...VALID_DRAFT,
      evidenceRefs: ['n1', 'n30', 'f-shot', 'uydurma', 'n1', 'c1'],
      redactionsApplied: 99,
    });
    const draft = parseByoChatResponse(response, { sentEvidenceIds: ['s1', 'n1', 'c1'], redactionsCount: 3, environmentSummary: '' });
    expect(draft.evidenceRefs).toEqual(['n1', 'c1']);
    expect(draft.redactionsApplied).toBe(3);
  });

  it('kopyalama bilgisi yoksa (boş küme) hiçbir referans kabul edilmez', () => {
    const draft = parseByoChatResponse(JSON.stringify(VALID_DRAFT), { sentEvidenceIds: [], redactionsCount: 0, environmentSummary: '' });
    expect(draft.evidenceRefs).toEqual([]);
  });

  it('yapıştırılan yanıta ekip maskeleme kuralları da uygulanır', () => {
    const response = JSON.stringify({ ...VALID_DRAFT, actualResult: 'Sipariş SIP-778899 düştü' });
    const draft = parseByoChatResponse(
      response,
      { sentEvidenceIds: ['n1'], redactionsCount: 0, environmentSummary: '' },
      { customRules: [{ name: 'Sipariş', pattern: 'SIP-\\d{6}', placeholderPrefix: 'SIPARIS' }] },
    );
    expect(draft.actualResult).not.toContain('SIP-778899');
  });
});
