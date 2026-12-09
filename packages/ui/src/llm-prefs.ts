import type { TeamConfig } from '@qa-copilot/core';
import { PROVIDER_PRESETS, type LlmProviderId } from '@qa-copilot/llm-adapters';
import type { UiPreferences } from './host-bridge.js';

type LlmPrefs = Pick<UiPreferences, 'llmProvider' | 'llmEndpoint' | 'llmModel'>;

/**
 * Ekip ayarındaki AI bölümünü tercihe çevirir. Ayar adres ya da model vermediğinde eski değer yalnızca
 * aynı sağlayıcı için korunur; başka sağlayıcının adresi yeni sağlayıcıya taşınmaz (istek yanlış hedefe gider).
 */
export function llmPrefsFromTeamConfig(prev: LlmPrefs, llm: TeamConfig['llm']): LlmPrefs {
  const provider = llm.provider as LlmProviderId;
  const sameProvider = provider === prev.llmProvider;
  return {
    llmProvider: provider,
    llmEndpoint: llm.endpoint ?? (sameProvider ? prev.llmEndpoint : ''),
    llmModel: llm.model ?? (sameProvider ? prev.llmModel : (PROVIDER_PRESETS[provider]?.defaultModel ?? '')),
  };
}
