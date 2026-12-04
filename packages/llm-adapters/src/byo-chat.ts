import type { EvidenceBundle } from '@qa-copilot/core';
import type { BugDraft, DraftTone } from '@qa-copilot/jira-kit';
import { buildBugDraftPrompt } from '@qa-copilot/prompts';
import { redactEvidenceBundle, type RedactionOptions } from '@qa-copilot/redaction';
import { parseJsonBugDraft, redactBugDraftTextFields } from './json-guard.js';

/**
 * BYO-Chat ("Kendi AI Sohbetim") Modu:
 * Kişisel ChatGPT Plus, Claude Pro, Gemini veya GitHub Copilot Chat üyeliği olan kullanıcıların
 * API anahtarı veya ToS riski olmadan tek tıkla kopyalayıp kendi sohbet penceresinde
 * çalıştırabileceği maskelenmiş & injection-korumalı tam prompt metnini üretir.
 */
export function buildCopyableByoChatPrompt(
  rawBundle: EvidenceBundle,
  options: { tone?: DraftTone; redactionOptions?: RedactionOptions } = {},
): { fullPrompt: string; redactionsCount: number } {
  const { sanitized, report } = redactEvidenceBundle(rawBundle, options.redactionOptions);
  const built = buildBugDraftPrompt(sanitized, report, options.tone ? { tone: options.tone } : {});

  // Yanıt sözleşmesi sistem isteminin içindedir (tek kaynak: @qa-copilot/prompts contract)
  const fullPrompt = [built.systemPrompt, '', built.userPrompt].join('\n');

  return { fullPrompt, redactionsCount: report.totalRedactions };
}

/**
 * Kullanıcının kendi ChatGPT / Claude / Copilot sohbetinden kopyalayıp yapıştırdığı
 * yanıt içinden ilk dengeli JSON nesnesini çıkarır, Zod şemasıyla doğrular ve tüm metin
 * alanlarında PII maskelemesi uygulayarak güvenli BugDraft nesnesine çevirir.
 */
export function parseByoChatResponse(
  rawResponse: string,
  redactionOptions?: RedactionOptions,
): BugDraft {
  const parsed = parseJsonBugDraft(rawResponse);
  return redactBugDraftTextFields(parsed, redactionOptions);
}
