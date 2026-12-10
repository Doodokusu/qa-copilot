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
