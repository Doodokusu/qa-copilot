import { BugDraftSchema, type BugDraft } from '@qa-copilot/jira-kit';

/**
 * LLM'in döndürdüğü JSON metnini (olası ```json ... ``` sarmalayıcılarını temizleyerek)
 * Zod BugDraftSchema ile doğrular. Geçersiz çıktı UI'a asla ulaşamaz (AGENTS.md kuralı).
 */
export function parseAndValidateBugDraftJson(rawText: string): BugDraft {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch (err) {
    throw new Error(`LLM yanıtı geçerli JSON değil: ${err instanceof Error ? err.message : String(err)}`);
  }

  return BugDraftSchema.parse(parsed);
}

export function extractBase64FromDataUrl(dataUrl: string): { mimeType: string; data: string } | null {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!match || !match[1] || !match[2]) return null;
  return { mimeType: match[1], data: match[2] };
}
