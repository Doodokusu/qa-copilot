import { describe, expect, it } from 'vitest';
import { ZodError } from 'zod';
import type { EvidenceBundle } from '@qa-copilot/core';
import { ResilientLlmClient } from '../client.js';
import {
  LlmHttpError,
  LlmUserFacingError,
  classifyLlmError,
  describeLlmFailure,
  explainLlmError,
  isPermanentConfigFailure,
  throwIfNotOk,
  type LlmFailureKind,
} from '../errors.js';
import { LlmTruncatedOutputError } from '../http-utils.js';
import { testLlmConnection } from '../connection-test.js';
import { AnthropicMessagesProvider } from '../providers/anthropic.js';
import { AzureOpenAiProvider } from '../providers/azure-openai.js';
import { GeminiApiProvider } from '../providers/gemini-api.js';
import { MockLlmProvider } from '../providers/mock.js';
import { OpenAiCompatibleProvider } from '../providers/openai-compatible.js';

const KEY = ['sk', 'test', 'abcdef1234567890'].join('-');

const resp = (status: number, body: unknown = '') =>
  new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });

function bundle(): EvidenceBundle {
  return {
    id: 'b-1',
    createdAt: '2026-12-03T19:00:00Z',
    channel: 'web',
    environment: { platform: 'web', browser: 'Chrome 131', os: 'macOS 15', url: 'https://shop.test/cart' },
    userNote: 'Kupon sonrası toplam NaN',
    steps: [{ id: 's1', timestamp: '10:00:00', action: 'click', label: 'Öde' }],
    networkErrors: [{ id: 'n1', timestamp: '10:00:01', method: 'POST', url: 'https://shop.test/api/pay', status: 500 }],
    consoleErrors: [],
    files: [],
    noiseFilteredCount: 0,
  };
}

const openai = (fetchImpl: typeof fetch) =>
  new OpenAiCompatibleProvider({
    providerId: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    model: 'm',
    apiKey: KEY,
    fetchImpl,
    maxRetries: 0,
  });

describe('classifyLlmError', () => {
  const http = (status: number) => new LlmHttpError('openai', status);
  it('pozitif: HTTP durumlarını anlamlı sınıflara ayırır', () => {
    const table: Array<[number, LlmFailureKind]> = [
      [401, 'auth'],
      [403, 'auth'],
      [404, 'not-found'],
      [405, 'not-found'],
      [429, 'rate-limit'],
      [400, 'bad-request'],
      [422, 'bad-request'],
      [500, 'server'],
      [503, 'server'],
    ];
    for (const [status, kind] of table) expect(classifyLlmError(http(status)), String(status)).toBe(kind);
  });

  it('pozitif: kesilme, zaman aşımı, ağ, bozuk çıktı sınıfları', () => {
    expect(classifyLlmError(new LlmTruncatedOutputError('length', 'openai'))).toBe('truncated');
    expect(classifyLlmError(new DOMException('zaman aşımı', 'TimeoutError'))).toBe('timeout');
    expect(classifyLlmError(new TypeError('fetch failed'))).toBe('network');
    expect(classifyLlmError(new ZodError([]))).toBe('invalid-output');
    expect(classifyLlmError(new SyntaxError('Unexpected token'))).toBe('invalid-output');
    expect(classifyLlmError(new Error('LLM yanıtı geçerli JSON değil: x'))).toBe('invalid-output');
    expect(classifyLlmError(new Error('openai boş yanıt döndürdü.'))).toBe('invalid-output');
  });

  it('negatif: tanınmayan hata "unknown"; yalnızca auth/not-found kalıcı yapılandırma hatasıdır', () => {
    expect(classifyLlmError(new Error('beklenmedik'))).toBe('unknown');
    expect(classifyLlmError('string hata')).toBe('unknown');
    const permanent = (['auth', 'not-found', 'rate-limit', 'bad-request', 'server', 'timeout', 'network', 'truncated', 'invalid-output', 'unknown', 'config'] as LlmFailureKind[]).filter(isPermanentConfigFailure);
    expect(permanent.sort()).toEqual(['auth', 'config', 'not-found']);
  });
});

describe('throwIfNotOk — HTTP gövdesi güvenle okunur', () => {
  it('pozitif: başarılı yanıtta fırlatmaz ve gövdeyi tüketmez', async () => {
    const r = resp(200, { ok: true });
    await expect(throwIfNotOk(r, 'openai')).resolves.toBeUndefined();
    expect(await r.json()).toEqual({ ok: true });
  });

  it('pozitif: 400 gövdesi neden olarak taşınır, tek satır ve ≤ 200 karakterdir; mesaj öneki korunur', async () => {
    const long = `Unsupported parameter: temperature\n${'x'.repeat(500)}`;
    const err = await throwIfNotOk(resp(400, long), 'openai').catch((e) => e);
    expect(err).toBeInstanceOf(LlmHttpError);
    expect(err.status).toBe(400);
    expect(err.message.startsWith('openai HTTP 400')).toBe(true);
    expect(err.detail).toContain('Unsupported parameter: temperature');
    expect(err.detail.length).toBeLessThanOrEqual(200);
    expect(err.detail).not.toMatch(/\n/);
  });

  it('pozitif: JSON hata gövdesinden error.message çıkarılır', async () => {
    const err = await throwIfNotOk(resp(400, { error: { message: 'model "x" does not support json_object' } }), 'openai').catch((e) => e);
    expect(err.detail).toBe('model "x" does not support json_object');
  });

  it('güvenlik: bilinen API anahtarı ve e-posta gövdeden SIZMAZ; 401/403 ayrıntısı gösterilir ama maskelenir', async () => {
    const body = `Incorrect API key provided: ${KEY}. Contact musteri@kurum.internal`;
    const bad = await throwIfNotOk(resp(400, body), 'openai', [KEY]).catch((e) => e);
    expect(`${bad.message} ${bad.detail}`).not.toContain(KEY);
    expect(`${bad.message} ${bad.detail}`).not.toContain('musteri@kurum.internal');
    for (const status of [401, 403]) {
      const auth = await throwIfNotOk(resp(status, body), 'openai', [KEY]).catch((e) => e);
      expect(auth.detail, String(status)).toContain('Incorrect API key provided');
      expect(`${auth.message} ${auth.detail}`).not.toContain(KEY);
      expect(`${auth.message} ${auth.detail}`).not.toContain('musteri@kurum.internal');
    }
  });

  it('güvenlik: hiçbir PII/anahtar desenine uymayan düz anahtar da yalnızca secrets listesiyle maskelenir (401/403 dahil)', async () => {
    const plain = ['dusuk', 'entropi', 'duz', 'anahtar'].join(' ');
    for (const status of [401, 403, 400]) {
      const err = await throwIfNotOk(resp(status, `unknown subscription key: ${plain}`), 'azure-claude', [plain]).catch((e) => e);
      expect(err.detail, String(status)).toContain('unknown subscription key');
      expect(`${err.message} ${err.detail}`, String(status)).not.toContain(plain);
    }
  });

  it('401/403 ayrıntısı (Azure gerekçesi) kullanıcı mesajına girer, 200 karakterle sınırlıdır', async () => {
    const azure = await throwIfNotOk(resp(403, { error: { message: 'Public access is disabled. Please configure private endpoint.' } }), 'azure-claude').catch((e) => e);
    const info = explainLlmError(azure);
    expect(info.kind).toBe('auth');
    expect(info.message).toContain('Public access is disabled');
    const long = await throwIfNotOk(resp(401, 'x'.repeat(5000)), 'azure-claude').catch((e) => e);
    expect(long.detail.length).toBeLessThanOrEqual(200);
  });

  it('negatif: gövde okunamazsa yine HTTP hatası fırlatır', async () => {
    const broken = { ok: false, status: 502, text: () => Promise.reject(new Error('stream')) } as unknown as Response;
    const err = await throwIfNotOk(broken, 'openai').catch((e) => e);
    expect(err).toBeInstanceOf(LlmHttpError);
    expect(err.status).toBe(502);
  });
});

describe('describeLlmFailure / explainLlmError — kullanıcıya Türkçe, kısa, sır içermeyen metin', () => {
  const kinds: LlmFailureKind[] = ['auth', 'not-found', 'rate-limit', 'bad-request', 'server', 'timeout', 'network', 'truncated', 'invalid-output', 'unknown', 'config'];
  it('pozitif: her sınıf için dolu ve kısa metin vardır', () => {
    for (const k of kinds) {
      const m = describeLlmFailure(k, { status: 401 });
      expect(m.length, k).toBeGreaterThan(8);
      expect(m.length, k).toBeLessThanOrEqual(220);
    }
    expect(describeLlmFailure('auth', { status: 401 })).toMatch(/anahtar/i);
    expect(describeLlmFailure('not-found', { status: 404 })).toMatch(/model|adres/i);
    expect(describeLlmFailure('rate-limit', { status: 429 })).toMatch(/kota|sınır/i);
    expect(describeLlmFailure('timeout')).toMatch(/zaman aşımı/i);
  });

  it('pozitif: not-found sağlayıcının ayrıntısını ekler (ör. "model artık yeni kullanıcılara açık değil")', () => {
    const msg = describeLlmFailure('not-found', { status: 404, detail: 'models/x is no longer available to new users' });
    expect(msg).toContain('no longer available to new users');
    expect(msg).toMatch(/model|adres/i);
    expect(describeLlmFailure('not-found', { status: 404 })).not.toContain('undefined');
  });

  it('pozitif: bad-request ayrıntıyı ekler; diğer sınıflar eklemez', () => {
    expect(describeLlmFailure('bad-request', { status: 400, detail: 'Unsupported parameter: temperature' })).toContain('Unsupported parameter: temperature');
    expect(describeLlmFailure('server', { status: 503, detail: 'iç ayrıntı' })).not.toContain('iç ayrıntı');
  });

  it('pozitif: explainLlmError HTTP hatasından durum ve ayrıntıyı çıkarır', () => {
    const e = explainLlmError(new LlmHttpError('openai', 400, 'json_object desteklenmiyor'));
    expect(e.kind).toBe('bad-request');
    expect(e.message).toContain('json_object desteklenmiyor');
    expect(e.permanent).toBe(false);
  });
});

describe('ResilientLlmClient — kalıcı yapılandırma hatasında sessiz Mock YOK, geçici hatada yedek + neden var', () => {
  it.each([
    ['geçersiz', { error: { message: 'API key not valid. Please pass a valid API key.' } }],
    ['süresi dolmuş', { error: { message: `API key expired. Renew this key: ${KEY}` } }],
    ['yapısal hata kodu', { error: { message: 'Invalid argument', details: [{ locale: 'en' }, { reason: 'API_KEY_INVALID' }] } }],
  ])('Gemini 400 anahtar hatasını bağlantı testinde ve taslak üretiminde auth sayar (%s)', async (_case, body) => {
    const provider = new GeminiApiProvider({ apiKey: KEY, fetchImpl: async () => resp(400, body), maxRetries: 0 });
    const ping = await testLlmConnection(provider);
    expect(ping).toMatchObject({ ok: false, kind: 'auth' });
    expect(ping.message).not.toContain(KEY);

    const err = await new ResilientLlmClient(provider).generateFromRawBundle(bundle()).catch((e) => e);
    expect(err).toBeInstanceOf(LlmUserFacingError);
    expect(err.kind).toBe('auth');
    expect(err.message).not.toContain(KEY);
  });

  it('Gemini 400 parametre hatası bad-request kalır', async () => {
    const provider = new GeminiApiProvider({
      apiKey: KEY, fetchImpl: async () => resp(400, { error: { message: 'Invalid generation parameter' } }), maxRetries: 0,
    });
    expect(await testLlmConnection(provider)).toMatchObject({ ok: false, kind: 'bad-request' });
  });

  it('401 → açık hata fırlatır (Mock’a düşmez); mesajda anahtar yoktur', async () => {
    const client = new ResilientLlmClient(openai((async () => resp(401, `bad key ${KEY}`)) as unknown as typeof fetch));
    const err = await client.generateFromRawBundle(bundle()).catch((e) => e);
    expect(err).toBeInstanceOf(LlmUserFacingError);
    expect(err.kind).toBe('auth');
    expect(err.message).toMatch(/anahtar/i);
    expect(err.message).not.toContain(KEY);
  });

  it('404 (yanlış model/adres) → açık hata; oturum özetinde de aynı', async () => {
    const client = new ResilientLlmClient(openai((async () => resp(404, 'not found')) as unknown as typeof fetch));
    const a = await client.generateFromRawBundle(bundle()).catch((e) => e);
    const b = await client.summarizeSessionFromRaw('Sepet', [bundle()], []).catch((e) => e);
    expect(a.kind).toBe('not-found');
    expect(b.kind).toBe('not-found');
  });

  it('429 ve 503 → Mock yedeği + fallbackKind + Türkçe fallbackMessage; fallbackReason teknik kalır', async () => {
    for (const [status, kind] of [[429, 'rate-limit'], [503, 'server']] as const) {
      const client = new ResilientLlmClient(openai((async () => resp(status, 'x')) as unknown as typeof fetch));
      const res = await client.generateFromRawBundle(bundle());
      expect(res.usedFallback, String(status)).toBe(true);
      expect(res.fallbackKind).toBe(kind);
      expect(res.fallbackMessage).toBeTruthy();
      expect(res.fallbackReason).toContain(`HTTP ${status}`);
      const s = await client.summarizeSessionFromRaw('Sepet', [bundle()], []);
      expect(s.fallbackKind).toBe(kind);
    }
  });

  it('bozuk çıktı → fallbackKind "invalid-output"', async () => {
    const ok = (async () =>
      resp(200, { choices: [{ finish_reason: 'stop', message: { content: '{"foo":"bar"}' } }] })) as unknown as typeof fetch;
    const res = await new ResilientLlmClient(openai(ok)).generateFromRawBundle(bundle());
    expect(res.usedFallback).toBe(true);
    expect(res.fallbackKind).toBe('invalid-output');
  });

  it('negatif: enableFallbackToMock=false iken ham hata olduğu gibi fırlatılır; başarılı yanıtta fallback alanları yoktur', async () => {
    const client = new ResilientLlmClient(openai((async () => resp(503, 'x')) as unknown as typeof fetch));
    const err = await client.generateFromRawBundle(bundle(), { enableFallbackToMock: false }).catch((e) => e);
    expect(err).toBeInstanceOf(LlmHttpError);
    const mock = await new ResilientLlmClient(new MockLlmProvider()).generateFromRawBundle(bundle());
    expect(mock.fallbackKind).toBeUndefined();
    expect(mock.fallbackMessage).toBeUndefined();
  });
});

describe('testLlmConnection — gerçek istek atan bağlantı testi', () => {
  type Maker = (f: typeof fetch) => { provider: ReturnType<typeof openai> | AzureOpenAiProvider | AnthropicMessagesProvider | GeminiApiProvider; urlPart: string; keyHeader: string };
  const makers: Record<string, Maker> = {
    'openai-uyumlu': (f) => ({ provider: openai(f), urlPart: '/chat/completions', keyHeader: 'authorization' }),
    azure: (f) => ({
      provider: new AzureOpenAiProvider({ endpoint: 'https://r.openai.azure.com', deploymentName: 'd', apiKey: KEY, fetchImpl: f, maxRetries: 0 }),
      urlPart: '/chat/completions',
      keyHeader: 'api-key',
    }),
    anthropic: (f) => ({
      provider: new AnthropicMessagesProvider({ providerId: 'anthropic', endpoint: 'https://api.anthropic.com/v1/messages', model: 'm', apiKey: KEY, fetchImpl: f, maxRetries: 0 }),
      urlPart: '/v1/messages',
      keyHeader: 'x-api-key',
    }),
    gemini: (f) => ({
      provider: new GeminiApiProvider({ model: 'gemini-2.5-flash', apiKey: KEY, fetchImpl: f, maxRetries: 0 }),
      urlPart: ':generateContent',
      keyHeader: 'x-goog-api-key',
    }),
  };

  for (const [name, make] of Object.entries(makers)) {
    it(`[${name}] pozitif: 200 → ok; istek doğru adrese/anahtarla gider, kanıt ve JSON modu içermez`, async () => {
      const calls: Array<{ url: string; headers: Record<string, string>; body: string }> = [];
      const f = (async (url: string, init: RequestInit) => {
        calls.push({ url: String(url), headers: Object.fromEntries(Object.entries((init.headers ?? {}) as Record<string, string>).map(([k, v]) => [k.toLowerCase(), v])), body: String(init.body) });
        return resp(200, { choices: [{ message: { content: 'OK' } }], content: [{ type: 'text', text: 'OK' }], candidates: [{ content: { parts: [{ text: 'OK' }] } }] });
      }) as unknown as typeof fetch;
      const { provider, urlPart, keyHeader } = make(f);
      const res = await testLlmConnection(provider);
      expect(res.ok).toBe(true);
      expect(res.message).toBeTruthy();
      expect(calls).toHaveLength(1);
      expect(calls[0]!.url).toContain(urlPart);
      expect(calls[0]!.headers[keyHeader]).toContain(KEY);
      expect(calls[0]!.body).not.toMatch(/response_format|responseMimeType|UNTRUSTED_EVIDENCE/);
      expect(JSON.stringify(res)).not.toContain(KEY);
    });

    it(`[${name}] 401 → ok=false, kind=auth, anahtar sızmaz; tek istek (yeniden deneme yok)`, async () => {
      let n = 0;
      const f = (async () => {
        n++;
        return resp(401, `invalid ${KEY}`);
      }) as unknown as typeof fetch;
      const res = await testLlmConnection(make(f).provider);
      expect(res.ok).toBe(false);
      expect(res.kind).toBe('auth');
      expect(res.message).toMatch(/anahtar/i);
      expect(JSON.stringify(res)).not.toContain(KEY);
      expect(n).toBe(1);
    });

    it(`[${name}] 503 → yeniden denenmez; ağ hatası → kind=network`, async () => {
      let n = 0;
      const f503 = (async () => {
        n++;
        return resp(503, 'x');
      }) as unknown as typeof fetch;
      const r1 = await testLlmConnection(make(f503).provider);
      expect(r1.kind).toBe('server');
      expect(n).toBe(1);
      const fNet = (async () => {
        throw new TypeError('fetch failed');
      }) as unknown as typeof fetch;
      expect((await testLlmConnection(make(fNet).provider)).kind).toBe('network');
    });
  }

  it('negatif: ping desteklemeyen yerel sağlayıcı (Mock) ağ çağrısı olmadan ok döner', async () => {
    const res = await testLlmConnection(new MockLlmProvider());
    expect(res.ok).toBe(true);
  });
});
