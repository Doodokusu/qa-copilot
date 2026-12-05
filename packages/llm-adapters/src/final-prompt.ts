import { sentEvidenceIdsFromPrompt, type BuiltPrompt } from '@qa-copilot/prompts';
import { redactText, type RedactionOptions } from '@qa-copilot/redaction';

/**
 * Modele gidecek istemin son savunma hattı: kullanıcı istemini bir kez daha maskeler ve modelin
 * gerçekten göreceği kanıt kimliklerini bu SON metinden yapısal olarak çıkarır.
 *
 * Neden ayrı modül? API yolu (`ResilientLlmClient`) ile BYO-Chat (kopyala-yapıştır) aynı kuralı izlemeli:
 * ekip kuralı bir kimliği maskelediyse model onu görmedi, referans veremez. İki yol ayrı yazılınca
 * biri geride kalıyordu.
 */
export function finalizePromptForModel(
  built: BuiltPrompt,
  redactionOptions?: RedactionOptions,
): { prompt: BuiltPrompt; sentEvidenceIds: string[] } {
  const prompt = { ...built, userPrompt: redactText(built.userPrompt, redactionOptions).sanitized };
  const finalIds = new Set(sentEvidenceIdsFromPrompt(prompt.userPrompt));
  return { prompt, sentEvidenceIds: built.sentEvidenceIds.filter((id) => finalIds.has(id)) };
}
