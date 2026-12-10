import { describe, expect, it } from 'vitest';
import type { EvidenceBundle } from '@qa-copilot/core';
import {
  AzureOpenAiProvider,
  LlmHttpError,
  OpenAiCompatibleProvider,
  isOpenAiReasoningModel,
  omitsTemperature,
  type FetchLike,
} from '../index.js';

/**
 * Regresyon: GPT-5 ve o-serisi `temperature` için yalnızca varsayılanı kabul eder. Adaptörler 0.1 gönderdiği için
 * bağlantı testi (sıcaklıksız ping) geçiyor, ilk taslak isteği 400 ile düşüyordu (Foundry'deki sorunun OpenAI eşi).
 */
function bundle(): EvidenceBundle {
  return {
    id: 'b-gpt5-1',
    createdAt: '2026-12-08T19:00:00Z',
    channel: 'web',
    environment: { platform: 'web', browser: 'Chrome 131', os: 'macOS 15' },
    userNote: 'kupon denemesi',
    steps: [{ id: 's1', timestamp: '14:20:03', action: 'click', label: 'Kuponu Uygula' }],
    networkErrors: [],
    consoleErrors: [],
    files: [],
    noiseFilteredCount: 0,
  };
}

const DRAFT_JSON = JSON.stringify({
  title: '[WEB] Kupon uygulanınca toplam değişmiyor',
  severity: 'medium',
  suspectedLayer: 'backend',
  triageReasoning: 'Kanıt sınırlı (s1).',
  environmentSummary: 'Chrome 131 · macOS 15',
  preconditions: [],
  stepsToReproduce: ['Kuponu uygula.'],
  expectedResult: 'Toplam güncellenir.',
  actualResult: 'Toplam aynı kalır.',
  missingInformation: [],
  evidenceRefs: ['s1'],
  redactionsApplied: 0,
});

const UNSUPPORTED_TEMPERATURE = JSON.stringify({
  error: {
    message: "Unsupported value: 'temperature' does not support 0.1 with this model. Only the default (1) value is supported.",
    type: 'invalid_request_error',
    param: 'temperature',
    code: 'unsupported_value',
  },
});

function okDraft(): Response {
  return new Response(JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content: DRAFT_JSON } }] }), { status: 200 });
}

/** Sıcaklıklı her isteği gerçek akıl yürütme modeli gibi 400 ile reddeden sahte uç. */
function reasoningServer(): { fetchImpl: FetchLike; bodies: Array<Record<string, unknown>> } {
  const bodies: Array<Record<string, unknown>> = [];
  const fetchImpl: FetchLike = async (_url, init) => {
    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    bodies.push(body);
    return 'temperature' in body ? new Response(UNSUPPORTED_TEMPERATURE, { status: 400 }) : okDraft();
  };
  return { fetchImpl, bodies };
}

const PROMPT = { prompt: { systemPrompt: 's', userPrompt: 'u', screenshotDataUrls: [] } } as never;

describe('OpenAI akıl yürütme modeli tanıma', () => {
  it('pozitif: GPT-5+, o-serisi, sağlayıcı önekli ve adında model geçen dağıtımlar', () => {
    for (const id of [
      'gpt-5', 'gpt-5-mini', 'gpt-5-nano', 'gpt-5.1', 'gpt-5.2-chat-latest', 'GPT-5', 'gpt-6',
      'openai/gpt-5', 'openai/o3', 'o1', 'o3-mini', 'o4-mini', 'o4-mini-high', 'qa-gpt-5-mini', 'kurum_o3',
    ]) {
      expect(isOpenAiReasoningModel(id), id).toBe(true);
      expect(omitsTemperature(id), id).toBe(true);
    }
  });

  it('negatif: GPT-4 ailesi, yerel modeller ve rastlantısal benzerlikler', () => {
    for (const id of [
      'gpt-4o', 'gpt-4o-mini', 'gpt-4.1-mini', 'gpt-4o1', 'gpt-35-turbo', 'gpt-3.5-turbo', 'qwen2.5:14b', 'llama3.1',
      'pro3', 'o-custom', 'qa-prod', 'anthropic/claude-sonnet-4.5',
    ]) {
      expect(isOpenAiReasoningModel(id), id).toBe(false);
    }
    expect(omitsTemperature('gpt-4.1-mini')).toBe(false);
    expect(omitsTemperature('claude-sonnet-5-5')).toBe(true);
  });
});

describe('OpenAI-uyumlu adaptör: GPT-5 / o-serisi', () => {
  it('tanınan akıl yürütme modelinde taslak ve özet temperature göndermez (tek istek)', async () => {
    for (const model of ['gpt-5-mini', 'o4-mini', 'openai/gpt-5']) {
      const { fetchImpl, bodies } = reasoningServer();
      const provider = new OpenAiCompatibleProvider({
        providerId: 'openai', baseUrl: 'https://api.openai.example.test/v1', model, apiKey: 'unit-test-key-value', fetchImpl, maxRetries: 0,
      });
      await expect(provider.generateBugDraft(PROMPT)).resolves.toBeTruthy();
      await provider.summarizeSession({ sanitized: true, charterTitle: 'c', bundles: [bundle()], notes: [] }).catch(() => undefined);
      expect(bodies.length, model).toBe(2);
      expect(bodies.some((b) => 'temperature' in b), model).toBe(false);
    }
  });

  it('tanınmayan ad + sunucu sıcaklığı reddederse bir kez sıcaklıksız yeniden dener', async () => {
    const { fetchImpl, bodies } = reasoningServer();
    const provider = new OpenAiCompatibleProvider({
      providerId: 'openai-compatible', baseUrl: 'https://litellm.kurum.example.test/v1', model: 'kurum-akilli-model', apiKey: 'unit-test-key-value', fetchImpl, maxRetries: 0,
    });
    await expect(provider.generateBugDraft(PROMPT)).resolves.toBeTruthy();
    expect(bodies.map((b) => b['temperature'])).toEqual([0.1, undefined]);
  });
});

describe('Azure OpenAI adaptörü: GPT-5 / o-serisi dağıtımları', () => {
  function azure(deploymentName: string, fetchImpl: FetchLike) {
    return new AzureOpenAiProvider({
      endpoint: 'https://kurum-ai.openai.azure.com', deploymentName, apiKey: 'dummy-azure-key', fetchImpl, maxRetries: 0,
    });
  }

  it('adında model geçen dağıtımda temperature gitmez (tek istek)', async () => {
    const { fetchImpl, bodies } = reasoningServer();
    await expect(azure('qa-gpt-5-mini', fetchImpl).generateBugDraft(PROMPT)).resolves.toBeTruthy();
    expect(bodies.length).toBe(1);
    expect('temperature' in bodies[0]!).toBe(false);
  });

  it('kurum adlı dağıtımda (qa-prod) sıcaklık reddedilirse taslak ve özet bir kez sıcaklıksız yeniden dener', async () => {
    const { fetchImpl, bodies } = reasoningServer();
    const provider = azure('qa-prod', fetchImpl);
    await expect(provider.generateBugDraft(PROMPT)).resolves.toBeTruthy();
    await provider.summarizeSession({ sanitized: true, charterTitle: 'c', bundles: [bundle()], notes: [] }).catch(() => undefined);
    expect(bodies.map((b) => b['temperature'])).toEqual([0.1, undefined, 0.1, undefined]);
  });

  it('GPT-4 dağıtımı sıcaklığı korur; sıcaklık dışındaki 400 tekrar edilmez', async () => {
    const bodies: Array<Record<string, unknown>> = [];
    const fetchImpl: FetchLike = async (_url, init) => {
      bodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      return new Response(JSON.stringify({ error: { message: "Invalid value for 'response_format'.", param: 'response_format' } }), { status: 400 });
    };
    const err = await azure('gpt-4o-qa', fetchImpl).generateBugDraft(PROMPT).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(LlmHttpError);
    expect((err as LlmHttpError).status).toBe(400);
    expect(bodies.map((b) => b['temperature'])).toEqual([0.1]);
  });

  it('başka bir parametre "unsupported" ise (qa-prod) sıcaklıksız yeniden deneme yapılmaz', async () => {
    const bodies: Array<Record<string, unknown>> = [];
    const fetchImpl: FetchLike = async (_url, init) => {
      bodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      return new Response(
        JSON.stringify({ error: { message: "Unsupported parameter: 'response_format' is not supported with this model.", param: 'response_format', code: 'unsupported_parameter' } }),
        { status: 400 },
      );
    };
    const err = await azure('qa-prod', fetchImpl).generateBugDraft(PROMPT).catch((e: unknown) => e);
    expect((err as LlmHttpError).status).toBe(400);
    expect(bodies.map((b) => b['temperature'])).toEqual([0.1]);
  });

  it('sıcaklıksız yeniden deneme de 400 dönerse hata görünür kalır (sonsuz döngü yok)', async () => {
    let calls = 0;
    const fetchImpl: FetchLike = async () => {
      calls += 1;
      return new Response(UNSUPPORTED_TEMPERATURE, { status: 400 });
    };
    const err = await azure('qa-prod', fetchImpl).generateBugDraft(PROMPT).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(LlmHttpError);
    expect((err as LlmHttpError).detail).toContain('temperature');
    expect(calls).toBe(2);
  });
});
