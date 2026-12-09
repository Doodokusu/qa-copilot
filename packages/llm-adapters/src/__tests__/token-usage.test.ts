import { describe, expect, it } from 'vitest';
import type { EvidenceBundle } from '@qa-copilot/core';
import {
  AnthropicMessagesProvider,
  AzureOpenAiProvider,
  GeminiApiProvider,
  LlmUsageSchema,
  MockLlmProvider,
  OpenAiCompatibleProvider,
  ResilientLlmClient,
  readProviderUsage,
  type FetchLike,
  type LlmProvider,
} from '../index.js';

/**
 * Sağlayıcı token kullanımı (v0.4 T1/T2): sayaçlar sağlayıcı yanıtından okunur, sayı gelmezse tahminle
 * doldurulmaz. Yanıt kesilse ya da JSON bozuk olsa da faturalanan kullanım ölçülür.
 */
function bundle(): EvidenceBundle {
  return {
    id: 'b-usage-1',
    createdAt: '2026-12-09T10:00:00Z',
    channel: 'web',
    environment: { platform: 'web', browser: 'Chrome 131', os: 'macOS 15' },
    userNote: 'kupon denemesi',
    steps: [{ id: 's1', timestamp: '14:20:03', action: 'click', label: 'Kuponu uygula' }],
    networkErrors: [],
    consoleErrors: [],
    files: [],
    noiseFilteredCount: 0,
  };
}

const DRAFT = {
  title: 'Kupon uygulanınca toplam güncellenmiyor',
  findingCategory: 'functional',
  severity: 'high',
  suspectedLayer: 'frontend',
  triageReasoning: 'Kupon tıklandı, toplam değişmedi.',
  preconditions: ['Sepette ürün var.'],
  stepsToReproduce: ['Kuponu uygula.'],
  expectedResult: 'Toplam güncellenir.',
  actualResult: 'Toplam aynı kalır.',
  missingInformation: [],
  evidenceRefs: [],
};
const SUMMARY = {
  charterTitle: 'Kupon keşfi',
  summary: 'Kupon akışı denendi.',
  bugsCapturedCount: 1,
  coveredAreas: ['Kupon'],
  risksAndQuestions: [],
  suggestedEdgeCases: [],
};
const KEY = 'unit-test-key-value';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/** Sırayla yanıt veren sahte fetch; her çağrıyı sayar. */
function sequence(...responses: Array<() => Response>): FetchLike & { calls: number } {
  const f = (async () => {
    const next = responses[Math.min(f.calls, responses.length - 1)]!;
    f.calls++;
    return next();
  }) as unknown as FetchLike & { calls: number };
  f.calls = 0;
  return f;
}

const openAiBody = (content: unknown, extra: Record<string, unknown> = {}) => ({
  choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(content) } }],
  ...extra,
});

const OPENAI_USAGE = {
  usage: {
    prompt_tokens: 1240,
    completion_tokens: 310,
    prompt_tokens_details: { cached_tokens: 900 },
    completion_tokens_details: { reasoning_tokens: 128 },
  },
};

function openai(fetchImpl: FetchLike): LlmProvider {
  return new OpenAiCompatibleProvider({
    providerId: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4.1-mini',
    apiKey: KEY,
    fetchImpl,
    maxRetries: 0,
  });
}

describe('readProviderUsage — sağlayıcı alanları ortak sayaçlara çevrilir', () => {
  it('OpenAI biçimi: önbellek girişin parçasıdır; akıl yürütme ayrı alan', () => {
    expect(readProviderUsage('openai', OPENAI_USAGE)).toEqual({
      inputTokens: 1240,
      outputTokens: 310,
      cacheReadTokens: 900,
      reasoningTokens: 128,
    });
  });

  it('Claude biçimi: önbellek okuma/yazma input_tokens dışındadır, toplam girişe eklenir', () => {
    expect(
      readProviderUsage('anthropic', {
        usage: { input_tokens: 40, output_tokens: 300, cache_read_input_tokens: 1000, cache_creation_input_tokens: 200 },
      }),
    ).toEqual({ inputTokens: 1240, outputTokens: 300, cacheReadTokens: 1000, cacheWriteTokens: 200 });
  });

  it('Gemini biçimi: usageMetadata', () => {
    expect(
      readProviderUsage('gemini', {
        usageMetadata: { promptTokenCount: 1240, candidatesTokenCount: 310, cachedContentTokenCount: 900, thoughtsTokenCount: 64 },
      }),
    ).toEqual({ inputTokens: 1240, outputTokens: 310, cacheReadTokens: 900, reasoningTokens: 64 });
  });

  it('negatif: sayaç yoksa, negatif ya da sayı olmayan değer gelirse alan boş kalır (tahmin yok)', () => {
    expect(readProviderUsage('openai', { choices: [] })).toEqual({});
    expect(readProviderUsage('openai', { usage: { prompt_tokens: -5, completion_tokens: '310' } })).toEqual({});
    expect(readProviderUsage('anthropic', null)).toEqual({});
    expect(readProviderUsage('gemini', { usageMetadata: { promptTokenCount: 1.5 } })).toEqual({});
  });
});

describe('ResilientLlmClient — sonuçta sağlayıcı kullanımı (usage)', () => {
  it('OpenAI uyumlu: ölçülen giriş/çıkış, önbellek, 1 deneme ve bitiş nedeni', async () => {
    const client = new ResilientLlmClient(openai(sequence(() => json(openAiBody(DRAFT, OPENAI_USAGE)))));
    const res = await client.generateFromRawBundle(bundle());
    expect(res.usedFallback).toBe(false);
    expect(res.usage).toEqual({
      status: 'measured',
      inputTokens: 1240,
      outputTokens: 310,
      cacheReadTokens: 900,
      reasoningTokens: 128,
      attempts: 1,
      finishReason: 'stop',
    });
    expect(LlmUsageSchema.safeParse(res.usage).success).toBe(true);
    expect(res.estimatedTokens).toBeGreaterThan(0);
  });

  it('negatif: sağlayıcı sayı göndermezse "unreported"; yerel tahmin sayaca yazılmaz', async () => {
    const client = new ResilientLlmClient(openai(sequence(() => json(openAiBody(DRAFT)))));
    const res = await client.generateFromRawBundle(bundle());
    expect(res.usage).toEqual({ status: 'unreported', attempts: 1, finishReason: 'stop' });
  });

  it('yalnızca giriş bildirilirse ölçüldü sayılmaz', async () => {
    const client = new ResilientLlmClient(
      openai(sequence(() => json(openAiBody(DRAFT, { usage: { prompt_tokens: 50 } })))),
    );
    expect((await client.generateFromRawBundle(bundle())).usage).toMatchObject({ status: 'unreported', inputTokens: 50 });
  });

  it('kesilen yanıt yerel yedeğe düşer ama faturalanan uzak kullanım sonuçta kalır', async () => {
    const truncated = {
      choices: [{ finish_reason: 'length', message: { content: '{"title":' } }],
      ...OPENAI_USAGE,
    };
    const client = new ResilientLlmClient(openai(sequence(() => json(truncated))));
    const res = await client.generateFromRawBundle(bundle());
    expect(res.usedFallback).toBe(true);
    expect(res.usage).toMatchObject({ status: 'measured', inputTokens: 1240, outputTokens: 310, finishReason: 'length' });
  });

  it('şemaya uymayan JSON da ölçülür', async () => {
    const client = new ResilientLlmClient(openai(sequence(() => json(openAiBody({ bozuk: true }, OPENAI_USAGE)))));
    const res = await client.generateFromRawBundle(bundle());
    expect(res.usedFallback).toBe(true);
    expect(res.usage).toMatchObject({ status: 'measured', outputTokens: 310 });
  });

  it('429 ardından 200: iki deneme sayılır', async () => {
    const f = sequence(
      () => json({ error: 'rate' }, 429),
      () => json(openAiBody(DRAFT, OPENAI_USAGE)),
    );
    const provider = new OpenAiCompatibleProvider({
      providerId: 'openai',
      baseUrl: 'https://api.openai.com/v1',
      model: 'gpt-4.1-mini',
      apiKey: KEY,
      fetchImpl: f,
      maxRetries: 1,
      retryBaseDelayMs: 0,
    });
    const res = await new ResilientLlmClient(provider).generateFromRawBundle(bundle());
    expect(f.calls).toBe(2);
    expect(res.usage).toMatchObject({ status: 'measured', attempts: 2 });
  });

  it('sunucu hatasında uzak yanıt okunamaz: deneme sayılır, sayaç yoktur', async () => {
    const client = new ResilientLlmClient(openai(sequence(() => json({ error: 'x' }, 503))));
    const res = await client.generateFromRawBundle(bundle());
    expect(res.usedFallback).toBe(true);
    expect(res.usage).toEqual({ status: 'unreported', attempts: 1 });
  });

  it('negatif: yerel taslak (uzak çağrı yok) kullanım alanı taşımaz', async () => {
    const res = await new ResilientLlmClient(new MockLlmProvider()).generateFromRawBundle(bundle());
    expect(res.usage).toBeUndefined();
  });

  it('Azure OpenAI, Claude ve Gemini taslak ve oturum özetinde sayaçları okur', async () => {
    const cases: Array<{ name: string; make: (f: FetchLike) => LlmProvider; draft: unknown; summary: unknown }> = [
      {
        name: 'azure-openai',
        make: (fetchImpl) =>
          new AzureOpenAiProvider({ endpoint: 'https://r.openai.azure.com', deploymentName: 'qa-prod', apiKey: KEY, fetchImpl, maxRetries: 0 }),
        draft: openAiBody(DRAFT, OPENAI_USAGE),
        summary: openAiBody(SUMMARY, OPENAI_USAGE),
      },
      {
        name: 'anthropic',
        make: (fetchImpl) =>
          new AnthropicMessagesProvider({
            providerId: 'anthropic',
            endpoint: 'https://api.anthropic.com/v1/messages',
            model: 'claude-sonnet-5-5',
            apiKey: KEY,
            fetchImpl,
            maxRetries: 0,
          }),
        draft: {
          stop_reason: 'end_turn',
          content: [{ type: 'text', text: JSON.stringify(DRAFT) }],
          usage: { input_tokens: 340, output_tokens: 310, cache_read_input_tokens: 900 },
        },
        summary: {
          stop_reason: 'end_turn',
          content: [{ type: 'text', text: JSON.stringify(SUMMARY) }],
          usage: { input_tokens: 340, output_tokens: 310, cache_read_input_tokens: 900 },
        },
      },
      {
        name: 'gemini-api',
        make: (fetchImpl) => new GeminiApiProvider({ model: 'gemini-2.5-flash', apiKey: KEY, fetchImpl, maxRetries: 0 }),
        draft: {
          candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(DRAFT) }] } }],
          usageMetadata: { promptTokenCount: 1240, candidatesTokenCount: 310, cachedContentTokenCount: 900 },
        },
        summary: {
          candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(SUMMARY) }] } }],
          usageMetadata: { promptTokenCount: 1240, candidatesTokenCount: 310, cachedContentTokenCount: 900 },
        },
      },
    ];
    for (const c of cases) {
      const draft = await new ResilientLlmClient(c.make(sequence(() => json(c.draft)))).generateFromRawBundle(bundle());
      expect(draft.usedFallback, c.name).toBe(false);
      expect(draft.usage, c.name).toMatchObject({ status: 'measured', inputTokens: 1240, outputTokens: 310, cacheReadTokens: 900, attempts: 1 });
      const summary = await new ResilientLlmClient(c.make(sequence(() => json(c.summary)))).summarizeSessionFromRaw(
        'Kupon keşfi',
        [bundle()],
        [],
      );
      expect(summary.usedFallback, c.name).toBe(false);
      expect(summary.usage, c.name).toMatchObject({ status: 'measured', inputTokens: 1240, outputTokens: 310, attempts: 1 });
    }
  });
});
