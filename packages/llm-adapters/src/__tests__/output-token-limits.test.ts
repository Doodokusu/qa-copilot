import { describe, expect, it } from 'vitest';
import type { EvidenceBundle } from '@qa-copilot/core';
import {
  ADAPTIVE_DRAFT_MAX_OUTPUT_TOKENS,
  ADAPTIVE_SUMMARY_MAX_OUTPUT_TOKENS,
  AnthropicMessagesProvider,
  AwsBedrockProvider,
  OpenAiCompatibleProvider,
  PROVIDER_PRESETS,
  DRAFT_MAX_OUTPUT_TOKENS,
  SUMMARY_MAX_OUTPUT_TOKENS,
  isAdaptiveThinkingClaude,
  rejectsSamplingParams,
  type FetchLike,
} from '../index.js';

/**
 * Regresyon: Claude (Anthropic/Foundry/LiteLLM) taslağı 2048 token tavanına çarpıp "Yanıt token sınırında
 * kesildi" veriyordu. Tavan yalnızca çıktıyı zorunlu sınırlayan adaptörlerde (Anthropic, Bedrock) elle konur.
 */
function bundle(): EvidenceBundle {
  return {
    id: 'b-tok-1',
    createdAt: '2026-12-03T19:00:00Z',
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

function capture(): { fetchImpl: FetchLike; bodies: Array<Record<string, unknown>> } {
  const bodies: Array<Record<string, unknown>> = [];
  const fetchImpl: FetchLike = async (_url, init) => {
    bodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
    // Kesik çıktı: gövde yakalandıktan sonra hata fırlatması önemli değil
    return new Response(JSON.stringify({ stop_reason: 'max_tokens', stopReason: 'max_tokens', content: [], output: {} }), { status: 200 });
  };
  return { fetchImpl, bodies };
}

describe('Çıktı token tavanı (kesilme regresyonu)', () => {
  it('tavan sabitleri Claude yanıtını kesmeyecek kadar geniştir (taslak ≥ 4096, özet ≥ 2048)', () => {
    expect(DRAFT_MAX_OUTPUT_TOKENS).toBeGreaterThanOrEqual(4096);
    expect(SUMMARY_MAX_OUTPUT_TOKENS).toBeGreaterThanOrEqual(2048);
  });

  it('Anthropic/Azure Claude: taslak ve oturum özeti isteği sabitlerle gider', async () => {
    const { fetchImpl, bodies } = capture();
    const provider = new AnthropicMessagesProvider({
      providerId: 'azure-claude',
      endpoint: 'https://litellm.kurum.example.test/v1/messages',
      model: 'claude-sonnet',
      apiKey: 'unit-test-key-value',
      fetchImpl,
      maxRetries: 0,
    });
    await provider.generateBugDraft({ prompt: { systemPrompt: 's', userPrompt: 'u', screenshotDataUrls: [] } } as never).catch(() => undefined);
    await provider.summarizeSession({ sanitized: true, charterTitle: 'c', bundles: [bundle()], notes: [] }).catch(() => undefined);
    expect(bodies.map((b) => b['max_tokens'])).toEqual([DRAFT_MAX_OUTPUT_TOKENS, SUMMARY_MAX_OUTPUT_TOKENS]);
    // Tanınmayan (özel) dağıtım adında effort gönderilmez: Sonnet 4.5 / Haiku 4.5 bu alanı reddeder
    expect(bodies.every((b) => !('output_config' in b) && !('temperature' in b))).toBe(true);
  });

  it('Sonnet 5.5 (Foundry varsayılanı): temperature yok, düşük düşünme düzeyi, düşünmeye yer açan tavan', async () => {
    const { fetchImpl, bodies } = capture();
    const provider = new AnthropicMessagesProvider({
      providerId: 'azure-claude',
      endpoint: 'https://qa.services.ai.azure.com/anthropic/v1/messages',
      model: 'claude-sonnet-5-5',
      apiKey: 'unit-test-key-value',
      fetchImpl,
      maxRetries: 0,
    });
    await provider.generateBugDraft({ prompt: { systemPrompt: 's', userPrompt: 'u', screenshotDataUrls: [] } } as never).catch(() => undefined);
    await provider.summarizeSession({ sanitized: true, charterTitle: 'c', bundles: [bundle()], notes: [] }).catch(() => undefined);
    await provider.ping();
    expect(bodies.map((b) => b['max_tokens'])).toEqual([ADAPTIVE_DRAFT_MAX_OUTPUT_TOKENS, ADAPTIVE_SUMMARY_MAX_OUTPUT_TOKENS, 8]);
    expect(bodies.slice(0, 2).map((b) => b['output_config'])).toEqual([{ effort: 'low' }, { effort: 'low' }]);
    expect(bodies.some((b) => 'temperature' in b || 'top_p' in b || 'top_k' in b || 'thinking' in b)).toBe(false);
    // Foundry'nin varsayılan kotası (dakikada ~8.000 çıktı token'ı) tek çağrıya yetmeli
    expect(ADAPTIVE_DRAFT_MAX_OUTPUT_TOKENS).toBeGreaterThan(DRAFT_MAX_OUTPUT_TOKENS);
    expect(ADAPTIVE_DRAFT_MAX_OUTPUT_TOKENS).toBeLessThanOrEqual(8000);
  });

  it('uyarlanabilir düşünmeli Claude tanıma: pozitif ve negatif kimlikler', () => {
    for (const id of [
      'claude-sonnet-5-5',
      'claude-sonnet-5',
      'claude-sonnet-4-6',
      'claude-opus-4-7',
      'claude-opus-5-5',
      'claude-haiku-5-5',
      'claude-fable-5-2',
      'us.anthropic.claude-sonnet-5-5',
      'global.anthropic.claude-sonnet-5-5',
      'anthropic/claude-sonnet-5.5',
    ]) {
      expect(isAdaptiveThinkingClaude(id), id).toBe(true);
    }
    for (const id of [
      'claude-sonnet-4-5',
      'claude-sonnet-4-5-20250929',
      'claude-opus-4-20250514',
      'claude-opus-4-5',
      'claude-haiku-4-5',
      'claude-3-7-sonnet-latest',
      'anthropic/claude-3.7-sonnet',
      'anthropic/claude-sonnet-4.5',
      'claude-sonnet',
      'qa-claude',
      '',
    ]) {
      expect(isAdaptiveThinkingClaude(id), id).toBe(false);
    }
  });

  it('AWS Bedrock: taslak ve oturum özeti isteği sabitlerle gider', async () => {
    const { fetchImpl, bodies } = capture();
    const provider = new AwsBedrockProvider({
      region: 'eu-central-1',
      modelId: 'anthropic.claude-3-7-sonnet',
      gatewayUrl: 'https://gw.test',
      fetchImpl,
      maxRetries: 0,
    });
    await provider.generateBugDraft({ prompt: { systemPrompt: 's', userPrompt: 'u', screenshotDataUrls: [] } } as never).catch(() => undefined);
    await provider.summarizeSession({ sanitized: true, charterTitle: 'c', bundles: [bundle()], notes: [] }).catch(() => undefined);
    const limits = bodies.map((b) => (b['inferenceConfig'] as { maxTokens: number }).maxTokens);
    expect(limits).toEqual([DRAFT_MAX_OUTPUT_TOKENS, SUMMARY_MAX_OUTPUT_TOKENS]);
    expect(bodies.map((b) => (b['inferenceConfig'] as { temperature?: number }).temperature)).toEqual([0.1, 0.1]);
  });

  it('AWS Bedrock Sonnet 5.5 (varsayılan): temperature yok, düşünmeye yer açan tavan', async () => {
    expect(PROVIDER_PRESETS['aws-bedrock'].defaultModel).toBe('global.anthropic.claude-sonnet-5-5');
    const { fetchImpl, bodies } = capture();
    const provider = new AwsBedrockProvider({
      region: 'eu-central-1',
      modelId: PROVIDER_PRESETS['aws-bedrock'].defaultModel!,
      gatewayUrl: 'https://gw.test',
      fetchImpl,
      maxRetries: 0,
    });
    await provider.generateBugDraft({ prompt: { systemPrompt: 's', userPrompt: 'u', screenshotDataUrls: [] } } as never).catch(() => undefined);
    await provider.summarizeSession({ sanitized: true, charterTitle: 'c', bundles: [bundle()], notes: [] }).catch(() => undefined);
    expect(bodies.map((b) => b['inferenceConfig'])).toEqual([
      { maxTokens: ADAPTIVE_DRAFT_MAX_OUTPUT_TOKENS },
      { maxTokens: ADAPTIVE_SUMMARY_MAX_OUTPUT_TOKENS },
    ]);
  });

  it('OpenRouter/LiteLLM: Sonnet 5.5 (varsayılan) için temperature gitmez; GPT ve eski Claude için gider', async () => {
    expect(PROVIDER_PRESETS['openai-compatible'].defaultModel).toBe('anthropic/claude-sonnet-5.5');
    const sent: Array<[string, unknown]> = [];
    for (const model of ['anthropic/claude-sonnet-5.5', 'claude-opus-4-7', 'gpt-4.1-mini', 'anthropic/claude-sonnet-4.5']) {
      const { fetchImpl, bodies } = capture();
      const provider = new OpenAiCompatibleProvider({
        providerId: 'openai-compatible',
        baseUrl: 'https://openrouter.example.test/api/v1',
        model,
        apiKey: 'unit-test-key-value',
        fetchImpl,
        maxRetries: 0,
      });
      await provider.generateBugDraft({ prompt: { systemPrompt: 's', userPrompt: 'u', screenshotDataUrls: [] } } as never).catch(() => undefined);
      await provider.summarizeSession({ sanitized: true, charterTitle: 'c', bundles: [bundle()], notes: [] }).catch(() => undefined);
      for (const b of bodies) sent.push([model, b['temperature']]);
    }
    expect(sent).toEqual([
      ['anthropic/claude-sonnet-5.5', undefined],
      ['anthropic/claude-sonnet-5.5', undefined],
      ['claude-opus-4-7', undefined],
      ['claude-opus-4-7', undefined],
      ['gpt-4.1-mini', 0.1],
      ['gpt-4.1-mini', 0.1],
      ['anthropic/claude-sonnet-4.5', 0.1],
      ['anthropic/claude-sonnet-4.5', 0.1],
    ]);
  });

  it('örnekleme ayarını reddeden Claude tanıma: pozitif ve negatif kimlikler', () => {
    for (const id of ['claude-sonnet-5-5', 'claude-sonnet-5', 'claude-opus-4-7', 'claude-opus-5-5', 'claude-haiku-5-5', 'claude-fable-5']) {
      expect(rejectsSamplingParams(id), id).toBe(true);
    }
    for (const id of ['claude-sonnet-4-6', 'claude-opus-4-6', 'claude-sonnet-4-5', 'claude-haiku-4-5', 'gpt-4.1-mini', 'qa-claude']) {
      expect(rejectsSamplingParams(id), id).toBe(false);
    }
  });
});
