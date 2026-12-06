import { describe, expect, it, vi } from 'vitest';
import type { EvidenceBundle } from '@qa-copilot/core';
import {
  AnthropicMessagesProvider,
  AwsBedrockProvider,
  AzureOpenAiProvider,
  GeminiApiProvider,
  MockLlmProvider,
  OpenAiCompatibleProvider,
  PROVIDER_PRESETS,
  ResilientLlmClient,
  VertexAiProvider,
  buildCopyableByoChatPrompt,
  parseByoChatResponse,
  type FetchLike,
} from '../index.js';

const validDraftJson = JSON.stringify({
  title: '[WEB] POST /api/cart/coupon HTTP 500 hatası',
  severity: 'high',
  suspectedLayer: 'backend',
  triageReasoning: 'POST /api/cart/coupon 500 döndü (n1).',
  environmentSummary: 'Chrome 131 · macOS 15',
  preconditions: ['Sepette ürün vardır.'],
  stepsToReproduce: ['Kupon kodunu uygula.'],
  expectedResult: 'İndirim uygulanmalıdır.',
  actualResult: 'Sunucu 500 döndü.',
  missingInformation: [],
  evidenceRefs: ['n1'],
  redactionsApplied: 2,
});

function sampleBundle(): EvidenceBundle {
  return {
    id: 'b-llm-1',
    createdAt: '2026-12-03T19:00:00Z',
    channel: 'web',
    environment: { platform: 'web', browser: 'Chrome 131', os: 'macOS 15' },
    userNote: 'ahmet@test.internal ile kupon denedim',
    steps: [{ id: 's1', timestamp: '14:20:03', action: 'click', label: 'Kuponu Uygula' }],
    networkErrors: [
      {
        id: 'n1',
        timestamp: '14:20:07',
        method: 'POST',
        url: 'https://shop.test.internal/api/cart/coupon',
        status: 500,
        requestHeaders: { Authorization: 'Bearer sample-test-header' },
      },
    ],
    consoleErrors: [],
    files: [],
    noiseFilteredCount: 12,
  };
}

describe('@qa-copilot/llm-adapters — Kurumsal + Genel + Yerel + BYO-Chat Sağlayıcılar', () => {
  it('Azure OpenAI adaptörü doğru endpoint, api-key ve maskelenmiş <UNTRUSTED_EVIDENCE> ile çağrı atar', async () => {
    const fetchMock = vi.fn<FetchLike>(async () =>
      new Response(JSON.stringify({ choices: [{ message: { content: validDraftJson } }] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const provider = new AzureOpenAiProvider({
      endpoint: 'https://kurum-ai.openai.azure.com',
      deploymentName: 'gpt-4o-qa',
      apiKey: 'dummy-azure-key',
      fetchImpl: fetchMock,
    });

    const result = await new ResilientLlmClient(provider).generateFromRawBundle(sampleBundle());
    expect(result.usedFallback).toBe(false);
    expect(result.providerId).toBe('azure-openai');

    const [calledUrl, init] = fetchMock.mock.calls[0]!;
    expect(String(calledUrl)).toContain('/openai/deployments/gpt-4o-qa/chat/completions');
    expect((init?.headers as Record<string, string>)['api-key']).toBe('dummy-azure-key');
    expect(String(init?.body)).not.toContain('ahmet@test.internal');
    expect(String(init?.body)).not.toContain('sample-test-header');
    expect(String(init?.body)).toContain('<UNTRUSTED_EVIDENCE>');
  });

  it('Azure Claude (AI Foundry) & Anthropic Messages API adaptörü x-api-key ve anthropic-version ile çağrı atar', async () => {
    const fetchMock = vi.fn<FetchLike>(async () =>
      new Response(JSON.stringify({ content: [{ type: 'text', text: validDraftJson }] }), {
        status: 200,
      }),
    );

    const provider = new AnthropicMessagesProvider({
      providerId: 'azure-claude',
      endpoint: 'https://kurum-foundry.services.ai.azure.com/anthropic/v1/messages',
      model: 'claude-sonnet-4-5',
      apiKey: 'dummy-foundry-key',
      fetchImpl: fetchMock,
    });

    const result = await new ResilientLlmClient(provider).generateFromRawBundle(sampleBundle());
    expect(result.providerId).toBe('azure-claude');
    expect(result.usedFallback).toBe(false);
    const [calledUrl, init] = fetchMock.mock.calls[0]!;
    expect(String(calledUrl)).toContain('services.ai.azure.com/anthropic/v1/messages');
    expect((init?.headers as Record<string, string>)['x-api-key']).toBe('dummy-foundry-key');
    expect((init?.headers as Record<string, string>)['anthropic-version']).toBe('2023-06-01');
  });

  it('GitHub Models (Copilot/PAT ekosistemi) ve Yerel Ollama tek OpenAiCompatibleProvider ile çalışır', async () => {
    const fetchMock = vi.fn<FetchLike>(async () =>
      new Response(JSON.stringify({ choices: [{ message: { content: validDraftJson } }] }), { status: 200 }),
    );

    const ghProvider = new OpenAiCompatibleProvider({
      providerId: 'github-models',
      baseUrl: PROVIDER_PRESETS['github-models'].defaultEndpoint!,
      model: 'openai/gpt-4.1-mini',
      apiKey: 'dummy-github-pat',
      fetchImpl: fetchMock,
    });

    const ghRes = await new ResilientLlmClient(ghProvider).generateFromRawBundle(sampleBundle());
    expect(ghRes.providerId).toBe('github-models');
    expect(String(fetchMock.mock.calls[0]![0])).toBe('https://models.github.ai/inference/chat/completions');

    // Yerel Ollama: API anahtarı gerektirmez!
    const ollamaProvider = new OpenAiCompatibleProvider({
      providerId: 'ollama',
      baseUrl: PROVIDER_PRESETS.ollama.defaultEndpoint!,
      model: 'qwen2.5:14b',
      fetchImpl: fetchMock,
    });
    const health = await ollamaProvider.healthCheck();
    expect(health.ok).toBe(true);
    const ollamaRes = await new ResilientLlmClient(ollamaProvider).generateFromRawBundle(sampleBundle());
    expect(ollamaRes.providerId).toBe('ollama');
    expect(String(fetchMock.mock.calls[1]![0])).toBe('http://localhost:11434/v1/chat/completions');
  });

  it('Google AI Studio (Gemini API), Vertex AI ve AWS Bedrock adaptörleri doğru protokolde çalışır', async () => {
    const geminiFetch = vi.fn<FetchLike>(async () =>
      new Response(
        JSON.stringify({ candidates: [{ content: { parts: [{ text: validDraftJson }] } }] }),
        { status: 200 },
      ),
    );

    const geminiRes = await new ResilientLlmClient(
      new GeminiApiProvider({ apiKey: 'dummy-aistudio-key', fetchImpl: geminiFetch }),
    ).generateFromRawBundle(sampleBundle());
    expect(geminiRes.providerId).toBe('gemini-api');
    expect(String(geminiFetch.mock.calls[0]![0])).toContain('generativelanguage.googleapis.com');

    const vertexRes = await new ResilientLlmClient(
      new VertexAiProvider({
        projectId: 'kurum-qa',
        location: 'europe-west1',
        model: 'gemini-2.5-flash',
        accessToken: 'dummy-oauth',
        fetchImpl: geminiFetch,
      }),
    ).generateFromRawBundle(sampleBundle());
    expect(vertexRes.providerId).toBe('vertex-ai');

    const bedrockFetch = vi.fn<FetchLike>(async () =>
      new Response(
        JSON.stringify({ output: { message: { content: [{ text: validDraftJson }] } } }),
        { status: 200 },
      ),
    );
    const bedrockRes = await new ResilientLlmClient(
      new AwsBedrockProvider({
        region: 'eu-central-1',
        modelId: 'anthropic.claude-3-7-sonnet',
        gatewayUrl: 'https://qa-gateway.kurum.internal',
        fetchImpl: bedrockFetch,
      }),
    ).generateFromRawBundle(sampleBundle());
    expect(bedrockRes.providerId).toBe('aws-bedrock');
  });

  it('BYO-Chat (ChatGPT Plus / Claude Pro / Copilot Chat) maskelenmiş prompt üretir ve yapıştırılan JSON yanıtı doğrular', () => {
    const { fullPrompt, redactionsCount } = buildCopyableByoChatPrompt(sampleBundle());
    expect(redactionsCount).toBeGreaterThanOrEqual(2);
    expect(fullPrompt).not.toContain('ahmet@test.internal');
    expect(fullPrompt).not.toContain('sample-test-header');
    expect(fullPrompt).toContain('<UNTRUSTED_EVIDENCE>');

    const parsed = parseByoChatResponse(`\`\`\`json\n${validDraftJson}\n\`\`\``, { sentEvidenceIds: [], redactionsCount, environmentSummary: '' });
    expect(parsed.title).toContain('POST /api/cart/coupon');
    expect(parsed.suspectedLayer).toBe('backend');
  });

  it('Bulut LLM 503 veya geçersiz JSON döndürdüğünde otomatik Mock yedeğine düşer (Graceful Degradation)', async () => {
    const failingFetch = vi.fn<FetchLike>(async () => new Response('Service Unavailable', { status: 503 }));
    const provider = new AzureOpenAiProvider({
      endpoint: 'https://kurum-ai.openai.azure.com',
      deploymentName: 'gpt-4o-qa',
      apiKey: 'dummy-key',
      fetchImpl: failingFetch,
    });

    const result = await new ResilientLlmClient(provider).generateFromRawBundle(sampleBundle());
    expect(result.usedFallback).toBe(true);
    expect(result.providerId).toBe('mock');
    expect(result.fallbackReason).toContain('503');
  });

  it('MockLlmProvider keşifsel test oturum özeti üretir', async () => {
    const report = await new MockLlmProvider().summarizeSession({
      sanitized: true,
      charterTitle: 'Ödeme Akışı Smoke',
      bundles: [sampleBundle()],
      notes: ['Kupon indirimi kenar durumu kontrol edilmeli'],
    });
    expect(report.bugsCapturedCount).toBe(1);
  });
});
