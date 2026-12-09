import type { TeamConfig } from '@qa-copilot/core';
import { PROVIDER_PRESETS, type LlmProviderId } from '@qa-copilot/llm-adapters';
import type { LlmProfiles, UiPreferences } from './host-bridge.js';

type LlmPrefs = Pick<UiPreferences, 'llmProvider' | 'llmEndpoint' | 'llmModel'> & { llmProfiles?: LlmProfiles };
type LlmPrefsResult = Pick<UiPreferences, 'llmProvider' | 'llmEndpoint' | 'llmModel' | 'llmProfiles'>;

/** Adres ve model taşımayan profiller: yerel taslak ve kendi sohbetim. */
const PROFILELESS: ReadonlySet<LlmProviderId> = new Set(['mock', 'byo-chat']);

/** Bırakılan sağlayıcının adres ve modelini profile yazar (anahtar asla girmez). */
function rememberCurrent(prefs: LlmPrefs): LlmProfiles {
  const profiles = prefs.llmProfiles ?? {};
  if (PROFILELESS.has(prefs.llmProvider)) return profiles;
  return { ...profiles, [prefs.llmProvider]: { endpoint: prefs.llmEndpoint, model: prefs.llmModel } };
}

function defaultsFor(provider: LlmProviderId): { endpoint: string; model: string } {
  return { endpoint: '', model: PROVIDER_PRESETS[provider]?.defaultModel ?? '' };
}

/**
 * Ayarlar'da sağlayıcı değişimi: bırakılan sağlayıcının adresi ve modeli saklanır, dönülen sağlayıcınınki
 * geri gelir. Kaydı yoksa adres boştur (boş = sağlayıcının varsayılanı) ve model önerilen varsayılandır.
 */
export function switchLlmProvider<T extends UiPreferences>(prefs: T, next: LlmProviderId): T {
  if (next === prefs.llmProvider) return prefs;
  const profiles = rememberCurrent(prefs);
  const restored = profiles[next] ?? defaultsFor(next);
  return { ...prefs, llmProvider: next, llmEndpoint: restored.endpoint, llmModel: restored.model, llmProfiles: profiles };
}

/**
 * Ekip ayarındaki AI bölümünü tercihe çevirir. Ayar adres ya da model vermediğinde eski değer yalnızca
 * aynı sağlayıcı için korunur; başka sağlayıcıya geçişte o sağlayıcının kayıtlı profili, yoksa varsayılan
 * kullanılır. Önceki sağlayıcının adresi yeni sağlayıcıya taşınmaz (istek yanlış hedefe giderdi).
 */
export function llmPrefsFromTeamConfig(prev: LlmPrefs, llm: TeamConfig['llm']): LlmPrefsResult {
  const provider = llm.provider as LlmProviderId;
  const sameProvider = provider === prev.llmProvider;
  const profiles = sameProvider ? (prev.llmProfiles ?? {}) : rememberCurrent(prev);
  const fallback = sameProvider
    ? { endpoint: prev.llmEndpoint, model: prev.llmModel }
    : (profiles[provider] ?? defaultsFor(provider));
  return {
    llmProvider: provider,
    llmEndpoint: llm.endpoint ?? fallback.endpoint,
    llmModel: llm.model ?? fallback.model,
    llmProfiles: profiles,
  };
}
