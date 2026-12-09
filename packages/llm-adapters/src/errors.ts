import { ZodError, z } from 'zod';
import { redactText } from '@qa-copilot/redaction';
import { LlmTruncatedOutputError, isTimeoutError } from './http-utils.js';

/**
 * LLM hatalarının kullanıcıya anlamlı sınıflandırılması.
 *
 * Neden: önceden her hata "openai HTTP 401" gibi bir metne dönüşüyor, UI da hepsini "AI yanıt vermedi" diye
 * gösteriyordu; yanlış anahtar ile geçici kesinti ayırt edilemiyordu. Burada hata (a) sınıflandırılır,
 * (b) Türkçe kısa bir nedene çevrilir, (c) kalıcı yapılandırma hatalarında (anahtar/model/adres) sessiz Mock
 * yedeğine düşülmez. Sağlayıcı gövdesi SIZINTI riski taşır: tek satıra indirilir, bilinen anahtar ve PII
 * maskelenir.
 */
export type LlmFailureKind =
  | 'auth'
  | 'not-found'
  | 'rate-limit'
  | 'bad-request'
  | 'server'
  | 'timeout'
  | 'network'
  | 'truncated'
  | 'invalid-output'
  | 'config'
  | 'unknown';

const MAX_DETAIL_CHARS = 200;
const MAX_BODY_READ_CHARS = 4000;
const GEMINI_KEY_ERROR_RE = /\b(?:API_KEY_(?:INVALID|EXPIRED)|API key (?:not valid|expired))\b/i;
const GeminiKeyErrorInfoSchema = z.object({ reason: z.enum(['API_KEY_INVALID', 'API_KEY_EXPIRED']) });
export const GEMINI_API_LABEL = 'Gemini API';

export class LlmHttpError extends Error {
  readonly status: number;
  readonly providerId: string;
  readonly detail?: string;

  constructor(providerId: string, status: number, detail?: string, readonly apiKeyRejected = false) {
    super(`${providerId} HTTP ${status}${detail ? `: ${detail}` : ''}`);
    this.name = 'LlmHttpError';
    this.status = status;
    this.providerId = providerId;
    if (detail !== undefined) this.detail = detail;
  }
}

/** Kullanıcıya olduğu gibi gösterilebilecek (Türkçe, sır içermeyen) hata; UI'da satır içi uyarıya gider. */
export class LlmUserFacingError extends Error {
  readonly kind: LlmFailureKind;
  readonly technicalMessage: string;

  constructor(message: string, kind: LlmFailureKind, cause?: unknown) {
    super(message);
    this.name = 'LlmUserFacingError';
    this.kind = kind;
    this.technicalMessage = cause instanceof Error ? cause.message : cause === undefined ? message : String(cause);
  }
}

function extractDetail(bodyText: string, checkGeminiKey: boolean): { text: string; apiKeyRejected: boolean } {
  let text = bodyText;
  let keyErrorInfo = false;
  try {
    const parsed: unknown = JSON.parse(bodyText);
    if (parsed && typeof parsed === 'object') {
      const rec = parsed as Record<string, unknown>;
      const err = rec['error'];
      const errorFields = err && typeof err === 'object' ? (err as Record<string, unknown>) : undefined;
      const msg =
        errorFields?.['message'] ??
        (typeof err === 'string' ? err : undefined) ??
        rec['message'];
      if (typeof msg === 'string') text = msg;
      const details = errorFields?.['details'];
      keyErrorInfo = checkGeminiKey && Array.isArray(details)
        && details.some((entry) => GeminiKeyErrorInfoSchema.safeParse(entry).success);
    }
  } catch {
    // JSON değil: ham metin
  }
  return { text, apiKeyRejected: keyErrorInfo || (checkGeminiKey && GEMINI_KEY_ERROR_RE.test(text)) };
}

/**
 * Başarısız yanıtı `LlmHttpError`a çevirir. `secrets` (ör. API anahtarı) gövdede geçse bile asla taşınmaz.
 * Ayrıntı her durumda tek satıra, en çok 200 karaktere indirilir ve PII maskelenir. 401/403 gövdesi de gösterilir:
 * Azure Foundry gibi sağlayıcılarda gerçek neden (ağ kısıtı, kapalı anahtar kimlik doğrulaması, yanlış kaynak)
 * yalnızca burada yazar; ayrıntı olmadan kullanıcı "anahtar reddedildi" ile kalıyordu.
 */
export async function throwIfNotOk(
  res: Response,
  providerLabel: string,
  secrets: ReadonlyArray<string | undefined> = [],
): Promise<void> {
  if (res.ok) return;

  let detail: string | undefined;
  let apiKeyRejected = false;
  try {
    const extracted = extractDetail((await res.text()).slice(0, MAX_BODY_READ_CHARS), res.status === 400 && providerLabel === GEMINI_API_LABEL);
    let text = extracted.text;
    apiKeyRejected = extracted.apiKeyRejected;
    for (const secret of secrets) {
      if (secret && secret.length >= 6) text = text.split(secret).join('[gizli]');
    }
    text = redactText(text.replace(/\s+/g, ' ').trim()).sanitized;
    text = text.replace(/\s+/g, ' ').trim().slice(0, MAX_DETAIL_CHARS);
    detail = text.length > 0 ? text : undefined;
  } catch {
    detail = undefined; // gövde okunamadı: yine de durum koduyla fırlat
  }
  throw new LlmHttpError(providerLabel, res.status, detail, apiKeyRejected);
}

const NETWORK_MESSAGE_RE = /fetch|network|load failed|connect|econn|enotfound|redirect/i;
const INVALID_OUTPUT_RE = /geçerli JSON|dengeli ve geçerli|boş yanıt/i;

export function classifyLlmError(err: unknown): LlmFailureKind {
  if (err instanceof LlmHttpError) {
    const s = err.status;
    if (s === 401 || s === 403 || (s === 400 && err.apiKeyRejected)) return 'auth';
    if (s === 404 || s === 405) return 'not-found';
    if (s === 429) return 'rate-limit';
    if (s >= 500) return 'server';
    if (s >= 400) return 'bad-request';
    return 'unknown';
  }
  if (err instanceof LlmTruncatedOutputError) return 'truncated';
  if (isTimeoutError(err)) return 'timeout';
  if (err instanceof ZodError || (err instanceof Error && err.name === 'ZodError')) return 'invalid-output';
  if (err instanceof SyntaxError) return 'invalid-output';
  if (err instanceof Error && INVALID_OUTPUT_RE.test(err.message)) return 'invalid-output';
  if (err instanceof TypeError && NETWORK_MESSAGE_RE.test(err.message)) return 'network';
  return 'unknown';
}

/** Kalıcı yapılandırma hatası: tekrar denemek veya sessiz yedeğe düşmek yanıltıcıdır. */
export function isPermanentConfigFailure(kind: LlmFailureKind): boolean {
  return kind === 'auth' || kind === 'not-found' || kind === 'config';
}

export function describeLlmFailure(kind: LlmFailureKind, opts: { status?: number; detail?: string } = {}): string {
  const st = opts.status ? ` (${opts.status})` : '';
  switch (kind) {
    case 'auth':
      return `Anahtar reddedildi${st}${opts.detail ? ` (${opts.detail})` : ''}. Ayarlar'dan API anahtarını ve adresi kontrol et.`;
    case 'not-found':
      return `Model ya da sunucu adresi bulunamadı${st}${opts.detail ? ` (${opts.detail})` : ''}. Ayarlar'dan modeli ve adresi kontrol et.`;
    case 'rate-limit':
      return `Kota ya da hız sınırı aşıldı${st}; biraz sonra tekrar dene.`;
    case 'bad-request':
      return `Sağlayıcı isteği reddetti${st}${opts.detail ? `: ${opts.detail}` : '.'}`;
    case 'server':
      return `Sağlayıcı şu an yanıt vermiyor${st}; biraz sonra tekrar dene.`;
    case 'timeout':
      return 'Yanıt zaman aşımına uğradı; tekrar dene.';
    case 'network':
      return 'Sunucuya ulaşılamadı; bağlantıyı ve sunucu adresini kontrol et.';
    case 'truncated':
      return 'Yanıt token sınırında kesildi; kanıtı azaltıp tekrar dene.';
    case 'invalid-output':
      return 'Model yanıtı beklenen biçimde değildi.';
    case 'config':
      return "AI ayarları eksik ya da geçersiz; Ayarlar'ı kontrol et.";
    case 'unknown':
      return 'AI isteği başarısız oldu.';
  }
}

export interface LlmFailureInfo {
  kind: LlmFailureKind;
  message: string;
  status?: number;
  detail?: string;
  permanent: boolean;
}

export function explainLlmError(err: unknown): LlmFailureInfo {
  const kind = classifyLlmError(err);
  const http = err instanceof LlmHttpError ? err : undefined;
  const status = http?.status;
  const detail = http?.detail;
  return {
    kind,
    message: describeLlmFailure(kind, {
      ...(status !== undefined ? { status } : {}),
      ...(detail !== undefined ? { detail } : {}),
    }),
    ...(status !== undefined ? { status } : {}),
    ...(detail !== undefined ? { detail } : {}),
    permanent: isPermanentConfigFailure(kind),
  };
}
