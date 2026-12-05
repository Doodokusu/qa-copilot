import { EvidenceBundleSchema, RedactionCustomRuleSchema } from '@qa-copilot/core';
import { DraftToneSchema } from '@qa-copilot/jira-kit';
import { z } from 'zod';
import { MAX_LLM_TIMEOUT_MS } from './timeouts.js';
import { PROVIDER_PRESETS, type LlmProviderId } from './types.js';

/**
 * Eklenti mesaj sınırında (message-guard) panelden servis çalışanına gelen LLM isteklerinin şemaları.
 * AGENTS.md §2: hiçbir mesaj Zod'dan geçmeden işlenmez.
 *
 * Üst düzey istek ve `redactionOptions` `.strict()`: orada bilinmeyen alan istek reddedilir. Kanıt paketi
 * (`EvidenceBundleSchema`) içindeki bilinmeyen alanlar ise ayıklanır (işleyici ayıklanmış veriyi kullanır). Anahtar alanı (`apiKey` vb.)
 * hiçbir şemada yoktur; anahtar yalnızca servis çalışanının `chrome.storage.session` belleğinden okunur.
 * `signal` mesajla taşınmaz (köprü ayırır, iptal `LLM_ABORT` ile gelir).
 */

/** Sağlayıcı hedefi: bağlantı testi, taslak ve özet isteklerinde ortak. */
export const llmTargetFields = {
  provider: z.enum(Object.keys(PROVIDER_PRESETS) as [LlmProviderId, ...LlmProviderId[]]),
  endpoint: z.string().max(2048).optional(),
  model: z.string().max(200).optional(),
  timeoutMs: z.number().int().min(1).max(MAX_LLM_TIMEOUT_MS).optional(),
};

/** `@qa-copilot/redaction` `RedactionOptions` ile birebir (alan eklenirse burası da güncellenir). */
export const RedactionOptionsSchema = z
  .object({
    enableBuiltinTckn: z.boolean().optional(),
    enableBuiltinIban: z.boolean().optional(),
    enableBuiltinCreditCard: z.boolean().optional(),
    enableBuiltinJwt: z.boolean().optional(),
    enableBuiltinEmail: z.boolean().optional(),
    enableBuiltinPhoneTr: z.boolean().optional(),
    customRules: z.array(RedactionCustomRuleSchema.strict()).optional(),
    reportPreviouslyMasked: z.boolean().optional(),
  })
  .strict();

export const LlmGenerateDraftRequestSchema = z
  .object({
    ...llmTargetFields,
    bundle: EvidenceBundleSchema,
    redactionOptions: RedactionOptionsSchema.optional(),
    tone: DraftToneSchema,
    includeScreenshots: z.boolean().optional(),
    primaryNetworkErrorId: z.string().min(1).max(256).optional(),
  })
  .strict();

export const LlmSummarizeSessionRequestSchema = z
  .object({
    ...llmTargetFields,
    // Uzunluk sınırı yok: web yolu da sınırlamıyor; başlık özet hattında maskelenir
    charterTitle: z.string(),
    bundles: z.array(EvidenceBundleSchema),
    notes: z.array(z.string()).optional(),
    redactionOptions: RedactionOptionsSchema.optional(),
  })
  .strict();

/** Panelin ürettiği iptal eşleme kimliği (`llm-<zaman>-<rastgele>`); boş veya aşırı uzun kabul edilmez. */
export const LlmRequestIdSchema = z.string().min(1).max(100);

/** Şemaların çıktı tipleri: alıcı tiplerle iki yönlü eşitlik derlemede denetlenir (eklenti testi). */
export type RedactionOptionsInput = z.infer<typeof RedactionOptionsSchema>;
export type LlmGenerateDraftRequestInput = z.infer<typeof LlmGenerateDraftRequestSchema>;
export type LlmSummarizeSessionRequestInput = z.infer<typeof LlmSummarizeSessionRequestSchema>;
