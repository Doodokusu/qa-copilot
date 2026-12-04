import { describe, expect, it } from 'vitest';
import { DEFAULT_LLM_TIMEOUT_MS } from '../http-utils.js';
import {
  LOCAL_LLM_TIMEOUT_MS,
  MAX_LLM_TIMEOUT_MS,
  MIN_LLM_TIMEOUT_MS,
  resolveLlmTimeoutMs,
} from '../timeouts.js';

describe('resolveLlmTimeoutMs — sağlayıcıya göre varsayılan ve güvenli sınır', () => {
  it('pozitif: istek yoksa bulut sağlayıcıda 30 sn, yerelde (ollama veya loopback adres) 120 sn', () => {
    expect(resolveLlmTimeoutMs('openai')).toBe(DEFAULT_LLM_TIMEOUT_MS);
    expect(resolveLlmTimeoutMs('anthropic', 'https://api.anthropic.com/v1/messages')).toBe(30_000);
    expect(resolveLlmTimeoutMs('ollama')).toBe(LOCAL_LLM_TIMEOUT_MS);
    expect(resolveLlmTimeoutMs('openai-compatible', 'http://127.0.0.1:1234/v1')).toBe(120_000);
    expect(resolveLlmTimeoutMs('openai-compatible', 'http://localhost:1234/v1')).toBe(120_000);
  });

  it('pozitif: geçerli kullanıcı değeri aynen kullanılır', () => {
    expect(resolveLlmTimeoutMs('openai', undefined, 45_000)).toBe(45_000);
    expect(resolveLlmTimeoutMs('ollama', undefined, 10_000)).toBe(10_000);
  });

  it('negatif: sınır dışı değer kıstırılır (sonsuz bekleme / anlamsız kısa süre olmaz)', () => {
    expect(resolveLlmTimeoutMs('openai', undefined, 1)).toBe(MIN_LLM_TIMEOUT_MS);
    expect(resolveLlmTimeoutMs('openai', undefined, 10 * 60 * 60 * 1000)).toBe(MAX_LLM_TIMEOUT_MS);
  });

  it('negatif: 0, negatif, NaN, Infinity ve sayı olmayan değer "otomatik" varsayılana döner', () => {
    for (const bad of [0, -5, Number.NaN, Number.POSITIVE_INFINITY, '30000', null, {}]) {
      expect(resolveLlmTimeoutMs('openai', undefined, bad as unknown as number), String(bad)).toBe(30_000);
    }
    expect(resolveLlmTimeoutMs('ollama', undefined, 0)).toBe(120_000);
  });

  it('negatif: uzak adres "yerel" sayılmaz; geçersiz adres çökertmez', () => {
    expect(resolveLlmTimeoutMs('openai-compatible', 'https://llm.example.com/v1')).toBe(30_000);
    expect(resolveLlmTimeoutMs('openai-compatible', 'http://127.0.0.1.evil.test/v1')).toBe(30_000);
    expect(resolveLlmTimeoutMs('openai-compatible', 'not a url')).toBe(30_000);
  });
});
