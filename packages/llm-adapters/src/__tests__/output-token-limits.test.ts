import { describe, expect, it } from 'vitest';
import type { EvidenceBundle } from '@qa-copilot/core';
import {
  AnthropicMessagesProvider,
  AwsBedrockProvider,
  DRAFT_MAX_OUTPUT_TOKENS,
  SUMMARY_MAX_OUTPUT_TOKENS,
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
  });
});
