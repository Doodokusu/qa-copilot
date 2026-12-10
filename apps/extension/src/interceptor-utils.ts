import { hasGraphQlErrors } from '@qa-copilot/core';

// Sayfa yakalayıcı bu sabit ve yardımcıyı buradan alır (tek içe aktarma noktası; build tek dosyada paketler)
export { CAPTURED_BODY_LIMIT_CHARS, pickCorrelationHeaders } from '@qa-copilot/core';

/**
 * page-interceptor için saf yardımcılar (DOM/chrome bağımlılığı yok → birim test edilebilir).
 * page-interceptor.js build sırasında bu dosyayı içine paketler.
 */

/** İptal edilen istek (AbortController, SPA rota değişimi) bir hata değildir; rapora girmez. */
export function isAbortError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { name?: unknown }).name === 'AbortError';
}

export interface XhrLike {
  responseType: string;
  readonly responseText?: string;
  readonly response: unknown;
}

/**
 * XHR yanıt gövdesini responseType'a göre güvenle okur. blob/arraybuffer/document için okuma yapılmaz;
 * responseText'e yanlış tipte erişim InvalidStateError fırlatacağından her yol try/catch içindedir.
 */
export function readXhrBody(xhr: XhrLike, maxChars: number): string | undefined {
  try {
    if (xhr.responseType === '' || xhr.responseType === 'text') {
      const text = xhr.responseText;
      return typeof text === 'string' ? text.slice(0, maxChars) : undefined;
    }
    if (xhr.responseType === 'json') {
      return xhr.response === null || xhr.response === undefined ? undefined : JSON.stringify(xhr.response).slice(0, maxChars);
    }
  } catch {
    // erişilemeyen gövde: yalnızca durum koduyla devam
  }
  return undefined;
}

/** Göreli URL'yi sayfa adresiyle mutlaklaştırır; çözülemezse olduğu gibi döner. */
export function absoluteUrl(url: string, base: string): string {
  try {
    return new URL(url, base).href;
  } catch {
    return url;
  }
}

/**
 * Her JSON yanıtı okumak maliyetlidir: yalnızca POST (tipik GraphQL) veya graphql/gql/query yollarındaki
 * JSON yanıtlar 200 OK içindeki GraphQL hataları için incelenir.
 */
export function shouldInspectForGraphQl(method: string, url: string, contentType: string): boolean {
  if (!contentType.toLowerCase().includes('json')) return false;
  return method.toUpperCase() === 'POST' || /graphql|\/gql\b|\/query\b/i.test(url);
}

export function responseHasGraphQlErrors(text: string): boolean {
  return hasGraphQlErrors(text);
}

/**
 * 200 OK GraphQL errors[] tespitini gövde kırpmasından ÖNCE yapar; böylece 2 KB'den büyük
 * yanıtlar kırpılıp geçersiz JSON'a dönüşmeden yakalanır, saklanan özet yine maxBodyChars ile sınırlıdır.
 */
export function inspectResponseBodyForErrors(
  rawText: string,
  isHttpError: boolean,
  maxBodyChars: number,
  maxInspectChars = 512_000,
): { isError: boolean; responseBody?: string } {
  let isError = isHttpError;
  if (!isError && rawText.length <= maxInspectChars && responseHasGraphQlErrors(rawText)) {
    isError = true;
  }
  return isError ? { isError: true, responseBody: rawText.slice(0, maxBodyChars) } : { isError: false };
}

/** İstek gövdesini metne çevirir: dosya içeriği ve ikili veri ASLA okunmaz, yalnızca özeti yazılır. */
export function serializeRequestBody(body: unknown, maxChars: number): string | undefined {
  if (body === undefined || body === null) return undefined;
  if (typeof body === 'string') return body.slice(0, maxChars);
  if (body instanceof URLSearchParams) return body.toString().slice(0, maxChars);
  if (typeof FormData !== 'undefined' && body instanceof FormData) {
    const parts: string[] = [];
    body.forEach((value, key) => {
      parts.push(typeof value === 'string' ? `${key}=${value}` : `${key}=[dosya: ${(value as File).name ?? 'adsız'}]`);
    });
    return parts.join('&').slice(0, maxChars);
  }
  if (typeof Blob !== 'undefined' && body instanceof Blob) return `[ikili gövde: ${body.size} bayt]`;
  if (body instanceof ArrayBuffer) return `[ikili gövde: ${body.byteLength} bayt]`;
  if (ArrayBuffer.isView(body)) return `[ikili gövde: ${body.byteLength} bayt]`;
  return undefined;
}

/** console.error argümanları içindeki ilk Error'un stack'i (sınırlı). */
export function stackFromArgs(args: unknown[], maxChars: number): string | undefined {
  return stackFromError(args.find((arg) => arg instanceof Error), maxChars);
}

export function stackFromError(error: unknown, maxChars: number): string | undefined {
  if (error === null || typeof error !== 'object') return undefined;
  try {
    const { stack } = error as { stack?: unknown };
    return typeof stack === 'string' && stack ? stack.slice(0, maxChars) : undefined;
  } catch {
    return undefined;
  }
}

const FORMAT_MAX_DEPTH = 3;
const FORMAT_MAX_ITEMS = 20;

/**
 * Sitenin console.error argümanlarını sınırlı biçimde metne çevirir. `JSON.stringify` kullanılmaz: dev bir nesnede
 * sayfayı takar, getter ve toJSON çalıştırır. Burada yalnız kendi veri alanları okunur; derinlik, öğe sayısı ve
 * uzunluk sınırlıdır.
 */
export function formatConsoleArgs(args: unknown[], maxChars: number): string {
  let out = '';
  const push = (text: string) => { out += text.slice(0, Math.max(0, maxChars - out.length)); };
  const full = () => out.length >= maxChars;
  const seen = new WeakSet<object>();

  const walk = (value: unknown, depth: number): void => {
    if (full()) return;
    if (typeof value === 'string') return push(depth === 0 ? value : JSON.stringify(value.slice(0, maxChars)));
    if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint') return push(String(value));
    if (value === null) return push('null');
    if (typeof value !== 'object') return push(depth === 0 ? String(value === undefined ? 'undefined' : typeof value) : 'null');
    if (value instanceof Error) {
      let message = '';
      try { message = String(value.message); } catch { /* erişilemeyen mesaj */ }
      return push(depth === 0 ? message : JSON.stringify(message.slice(0, maxChars)));
    }
    if (value instanceof Date) {
      const time = value.getTime();
      return push(Number.isNaN(time) ? 'null' : `"${new Date(time).toISOString()}"`);
    }
    if (seen.has(value)) return push('"[Circular]"');
    if (depth > FORMAT_MAX_DEPTH) return push('"[…]"');
    seen.add(value);
    if (Array.isArray(value)) {
      push('[');
      for (let i = 0; i < value.length && i < FORMAT_MAX_ITEMS && !full(); i += 1) {
        if (i > 0) push(',');
        const item = Object.getOwnPropertyDescriptor(value, i);
        walk(item && 'value' in item ? item.value : null, depth + 1);
      }
      return push(']');
    }
    push('{');
    let count = 0;
    for (const key in value) {
      if (count >= FORMAT_MAX_ITEMS || full()) break;
      const field = Object.getOwnPropertyDescriptor(value, key);
      // Getter (erişimci) ve kalıtılan alan okunmaz; fonksiyon ve tanımsız değer JSON'daki gibi atlanır
      if (!field || !('value' in field) || field.value === undefined || typeof field.value === 'function' || typeof field.value === 'symbol') continue;
      if (count > 0) push(',');
      push(`${JSON.stringify(key)}:`);
      walk(field.value, depth + 1);
      count += 1;
    }
    push('}');
  };

  for (const arg of args) {
    if (full()) break;
    if (out) push(' ');
    try {
      walk(arg, 0);
    } catch {
      push('[okunamadı]');
    }
  }
  return out;
}

/**
 * Yanıt gövdesinin başını okur ve sınırı aşınca durur. Asıl yanıt sayfaya dokunulmadan döner; kopya en fazla
 * `maxBytes` kadar ve `timeoutMs` süresince okunur (açık kalan akış sonsuza dek beklenmez).
 */
export async function readResponsePrefix(response: Response, maxBytes: number, timeoutMs = 5000): Promise<{ text: string; truncated: boolean }> {
  const reader = response.body?.getReader();
  if (!reader) return { text: '', truncated: false };
  const decoder = new TextDecoder();
  let text = '';
  let bytes = 0;
  let expired = false;
  const timer = setTimeout(() => { expired = true; void reader.cancel().catch(() => undefined); }, timeoutMs);
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done || expired) return { text: text + decoder.decode(), truncated: expired };
      const room = maxBytes - bytes;
      bytes += value.byteLength;
      if (value.byteLength > room) {
        text += decoder.decode(value.subarray(0, Math.max(0, room)));
        return { text: text.slice(0, maxBytes), truncated: true };
      }
      text += decoder.decode(value, { stream: true });
    }
  } finally {
    clearTimeout(timer);
    void reader.cancel().catch(() => undefined);
  }
}
