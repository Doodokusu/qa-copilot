import type { NetworkError } from './schemas.js';

/**
 * Backend loglarında tek aramayla ilgili isteği bulduran izleme/korelasyon başlıkları. Yalnızca bu izin listesi
 * yakalanır: yanıt başlıklarının geri kalanı (set-cookie dahil) asla okunmaz ve oturum depolamasını şişirmez.
 */
export const CORRELATION_HEADER_NAMES = [
  'x-request-id',
  'x-correlation-id',
  'x-trace-id',
  'traceparent',
  'x-amzn-trace-id',
  'x-cloud-trace-context',
  'cf-ray',
  'request-id',
] as const;

/** Tek bir kimlik değerinin saklanan en çok uzunluğu (traceparent 55 karakterdir). */
export const MAX_CORRELATION_VALUE_CHARS = 128;

export interface CorrelationId {
  name: string;
  value: string;
}

/**
 * Yanıt başlıklarından izin listesindekileri okur. `getHeader` okunamayan başlık için null döner
 * (çapraz kaynaklı yanıtta sunucu `Access-Control-Expose-Headers` vermediyse tarayıcı başlığı saklar).
 */
export function pickCorrelationHeaders(
  getHeader: (name: string) => string | null | undefined,
): Record<string, string> | undefined {
  const out: Record<string, string> = {};
  for (const name of CORRELATION_HEADER_NAMES) {
    let raw: string | null | undefined;
    try {
      raw = getHeader(name);
    } catch {
      raw = null;
    }
    const value = typeof raw === 'string' ? raw.trim().slice(0, MAX_CORRELATION_VALUE_CHARS) : '';
    if (value.length > 0) out[name] = value;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/**
 * Bir ağ hatasındaki korelasyon kimlikleri: önce yanıt, sonra istek başlıkları (uygulamanın kendi gönderdiği
 * kimlik de aranabilir). Ad büyük/küçük harf duyarsızdır; aynı ad+değer bir kez döner.
 */
export function extractCorrelationIds(
  item: Pick<NetworkError, 'requestHeaders' | 'responseHeaders'>,
): CorrelationId[] {
  const wanted = new Set<string>(CORRELATION_HEADER_NAMES);
  const seen = new Set<string>();
  const out: CorrelationId[] = [];
  for (const headers of [item.responseHeaders, item.requestHeaders]) {
    if (!headers) continue;
    for (const [rawName, rawValue] of Object.entries(headers)) {
      const name = rawName.toLowerCase();
      const value = rawValue.trim();
      if (!wanted.has(name) || value.length === 0) continue;
      const key = `${name}\n${value}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ name, value });
    }
  }
  return out;
}
