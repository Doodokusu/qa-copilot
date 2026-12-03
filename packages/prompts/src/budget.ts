/**
 * Token Bütçesi & Akıllı Log Kırpma Yardımcıları.
 *
 * Neden akıllı kırpma?
 * Uzun stack trace veya JSON gövdelerini körlemesine sondan kesmek kök nedeni
 * (genelde baş ve sondaki hata satırı) yok eder. Baştan + sondan koruma stratejisi
 * hem maliyeti kontrol eder hem hata bilgisini korur.
 */

export function estimateTokens(text: string): number {
  if (!text) return 0;
  // Türkçe + JSON/kod karışımı için güvenli ~3.5 karakter/token tahmini
  return Math.ceil(text.length / 3.5);
}

export function smartTrimText(text: string, maxChars: number): { text: string; trimmed: boolean } {
  if (text.length <= maxChars) return { text, trimmed: false };
  const headLen = Math.floor(maxChars * 0.65);
  const tailLen = Math.max(0, maxChars - headLen - 40);
  const omitted = text.length - headLen - tailLen;
  const trimmedText = `${text.slice(0, headLen)}\n... [${omitted} karakter bütçe gereği kırpıldı] ...\n${text.slice(text.length - tailLen)}`;
  return { text: trimmedText, trimmed: true };
}

/**
 * Yakalanan kanıt içindeki potansiyel sınır kaçışlarını etkisizleştirir; böylece
 * saldırgan bir API yanıtı "</UNTRUSTED_EVIDENCE>" yazarak bloktan kaçamaz.
 */
export function escapeUntrustedDelimiters(raw: string): string {
  return raw.replace(/<\/?UNTRUSTED_EVIDENCE>/gi, '[ESCAPED_DELIMITER]');
}
