import type { EvidenceBundle } from '@qa-copilot/core';
import type { BugDraft, DraftTone } from '@qa-copilot/jira-kit';
import { buildBugDraftPrompt } from '@qa-copilot/prompts';
import { redactEvidenceBundle, type RedactionOptions } from '@qa-copilot/redaction';
import { parseAndValidateBugDraftJson } from './json-guard.js';

const JSON_CONTRACT_GUIDE = `Yanıtını YALNIZCA aşağıdaki alanlara sahip geçerli tek bir JSON nesnesi olarak döndür (ekstra açıklama yazma):
{
  "title": "Kısa ve net bug başlığı",
  "severity": "critical | high | medium | low",
  "suspectedLayer": "frontend | backend | mobile | data | unknown",
  "triageReasoning": "Kanıta dayalı 1 cümle kök neden değerlendirmesi",
  "environmentSummary": "Ortam özeti",
  "preconditions": ["Ön koşul 1"],
  "stepsToReproduce": ["Adım 1", "Adım 2"],
  "expectedResult": "Beklenen davranış",
  "actualResult": "Gerçekleşen davranış",
  "missingInformation": ["Kanıtlarda eksik olan bilgi varsa"],
  "evidenceRefs": ["n1"],
  "redactionsApplied": 0
}`;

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

  const fullPrompt = [
    built.systemPrompt,
    '',
    JSON_CONTRACT_GUIDE,
    '',
    built.userPrompt,
  ].join('\n');

  return { fullPrompt, redactionsCount: report.totalRedactions };
}

/**
 * Kullanıcının kendi ChatGPT / Claude / Copilot sohbetinden kopyalayıp yapıştırdığı
 * JSON yanıtını Zod şemasıyla doğrulayarak güvenli BugDraft nesnesine çevirir.
 */
export function parseByoChatResponse(rawResponse: string): BugDraft {
  return parseAndValidateBugDraftJson(rawResponse);
}
