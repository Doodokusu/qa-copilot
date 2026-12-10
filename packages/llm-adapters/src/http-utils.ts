import type { FetchLike } from './types.js';

export const DEFAULT_LLM_TIMEOUT_MS = 30_000;
export const DEFAULT_LLM_MAX_RETRIES = 2;
export const DEFAULT_LLM_RETRY_BASE_DELAY_MS = 250;
const MAX_RETRY_AFTER_MS = 5_000;

/**
 * Çıktı token tavanı: yalnızca çıktı sınırını ZORUNLU tutan (Anthropic Messages, Bedrock Converse) ya da
 * kullanıcıya söz verilen sağlayıcılar kullanır. Neden 2048/1024 yetmedi: Claude Türkçe ve 13 alanlı JSON'da
 * (`evidenceRefs`, adımlar, beklenen/gerçek sonuç) bu tavanı aşıp "Yanıt token sınırında kesildi" veriyordu.
 * Kota notu: Foundry'de kullandıkça öde varsayılanı dakikada ~8.000 çıktı token'ıdır; 4096 tek çağrıya sığar.
 */
export const DRAFT_MAX_OUTPUT_TOKENS = 4096;
export const SUMMARY_MAX_OUTPUT_TOKENS = 2048;
/**
 * Uyarlanabilir düşünmeli Claude (Sonnet/Opus 4.6+, Haiku 5+, Fable/Mythos): düşünme varsayılan açıktır ve
 * `max_tokens` düşünme + yanıtı birlikte sınırlar; yeni tokenizer aynı metni ~%30 daha çok token sayar.
 * 4096 bu modellerde taslağı kesebiliyordu. 6144, Foundry'nin dakikada ~8.000 çıktı token'lık varsayılan
 * kotasına tek çağrıda hâlâ sığar.
 */
export const ADAPTIVE_DRAFT_MAX_OUTPUT_TOKENS = 6144;
export const ADAPTIVE_SUMMARY_MAX_OUTPUT_TOKENS = 4096;

export interface ResilientFetchOptions {
  timeoutMs?: number | undefined;
  signal?: AbortSignal | undefined;
  maxRetries?: number | undefined;
  retryBaseDelayMs?: number | undefined;
  fetchImpl?: FetchLike | undefined;
  /** Her HTTP denemesinden önce çağrılır (kullanım ölçümünde deneme sayısı). */
  onAttempt?: (() => void) | undefined;
}

/**
 * LLM yanıtı token sınırına (`length` / `max_tokens` / `MAX_TOKENS`) takılıp
 * kesildiğinde fırlatılan açık hata sınıfı.
 */
export class LlmTruncatedOutputError extends Error {
  readonly code = 'LLM_TRUNCATED_OUTPUT' as const;
  readonly finishReason: string;
  readonly providerId?: string;

  constructor(finishReason: string, providerId?: string, message?: string) {
    const prefix = providerId ? `${providerId}: ` : '';
    super(
      message ??
        `${prefix}LLM çıktısı token sınırına (${finishReason}) takıldığı için kesildi. Kanıt boyutunu azaltın veya yeniden deneyin.`,
    );
    this.name = 'LlmTruncatedOutputError';
    this.finishReason = finishReason;
    if (providerId !== undefined) {
      this.providerId = providerId;
    }
  }
}

export function assertNotTruncated(
  finishReason: string | null | undefined,
  truncatedReasons: readonly string[],
  providerId?: string,
): void {
  if (finishReason && truncatedReasons.includes(finishReason)) {
    throw new LlmTruncatedOutputError(finishReason, providerId);
  }
}

function createDomError(name: 'AbortError' | 'TimeoutError', message: string): Error {
  if (typeof DOMException === 'function') {
    return new DOMException(message, name);
  }
  const err = new Error(message);
  err.name = name;
  return err;
}

function getAbortReason(signal: AbortSignal): unknown {
  if (signal.reason !== undefined) return signal.reason;
  return createDomError('AbortError', 'İstek kullanıcı tarafından iptal edildi.');
}

export function isAbortError(err: unknown): boolean {
  return (
    (typeof DOMException === 'function' && err instanceof DOMException && err.name === 'AbortError') ||
    (err instanceof Error && err.name === 'AbortError')
  );
}

export function isTimeoutError(err: unknown): boolean {
  return (
    (typeof DOMException === 'function' && err instanceof DOMException && err.name === 'TimeoutError') ||
    (err instanceof Error && err.name === 'TimeoutError')
  );
}

function isRetryableHttpStatus(status: number): boolean {
  return status === 429 || (status >= 500 && status <= 599);
}

/**
 * `Retry-After` başlığını (saniye veya HTTP-tarih) ms'ye çevirir; en fazla 5000ms ile sınırlar.
 */
export function parseRetryAfterMs(response: Response): number | null {
  const raw = response.headers.get('retry-after')?.trim();
  if (!raw) return null;

  if (/^\d+(?:\.\d+)?$/.test(raw)) {
    const seconds = Number(raw);
    if (!Number.isFinite(seconds)) return null;
    return Math.min(MAX_RETRY_AFTER_MS, Math.max(0, Math.round(seconds * 1000)));
  }

  const parsedDate = Date.parse(raw);
  if (Number.isFinite(parsedDate)) {
    const deltaMs = parsedDate - Date.now();
    return Math.min(MAX_RETRY_AFTER_MS, Math.max(0, deltaMs));
  }

  return null;
}

interface CombinedSignalHandle {
  signal: AbortSignal;
  isTimedOut: () => boolean;
  cleanup: () => void;
}

function createAttemptSignal(timeoutMs: number, externalSignal?: AbortSignal): CombinedSignalHandle {
  const hasNativeTimeout = typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function';
  const hasNativeAny = typeof AbortSignal !== 'undefined' && typeof AbortSignal.any === 'function';

  if (externalSignal) {
    if (hasNativeTimeout && hasNativeAny) {
      const timeoutSig = AbortSignal.timeout(timeoutMs);
      const combined = AbortSignal.any([externalSignal, timeoutSig]);
      return {
        signal: combined,
        isTimedOut: () => timeoutSig.aborted && !externalSignal.aborted,
        cleanup: () => {},
      };
    }

    const controller = new AbortController();
    let timedOut = false;
    const onExternalAbort = () => {
      controller.abort(getAbortReason(externalSignal));
    };
    externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort(createDomError('TimeoutError', `LLM isteği ${timeoutMs}ms zaman aşımına uğradı.`));
    }, timeoutMs);

    return {
      signal: controller.signal,
      isTimedOut: () => timedOut && !externalSignal.aborted,
      cleanup: () => {
        clearTimeout(timer);
        externalSignal.removeEventListener('abort', onExternalAbort);
      },
    };
  }

  if (hasNativeTimeout) {
    const timeoutSig = AbortSignal.timeout(timeoutMs);
    return {
      signal: timeoutSig,
      isTimedOut: () => timeoutSig.aborted,
      cleanup: () => {},
    };
  }

  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort(createDomError('TimeoutError', `LLM isteği ${timeoutMs}ms zaman aşımına uğradı.`));
  }, timeoutMs);

  return {
    signal: controller.signal,
    isTimedOut: () => timedOut,
    cleanup: () => clearTimeout(timer),
  };
}

function sleepWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(getAbortReason(signal));
  }
  if (ms <= 0) {
    return Promise.resolve();
  }
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(getAbortReason(signal!));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * Dayanıklı HTTP istemcisi (Madde 5.2):
 * - Her denemede `AbortSignal.timeout(timeoutMs)` ile kullanıcı `signal`'ını birleştirir.
 * - HTTP 429 ve 5xx yanıtlarında + geçici ağ hatalarında en fazla `maxRetries` kez yeniden dener.
 * - `Retry-After` başlığına (en fazla 5000ms tavanla) saygı gösterir.
 * - 4xx (400/401/403/404/422 vb.) hatalarda ve kullanıcı iptalinde (`AbortError`) ASLA yeniden denemez.
 */
export async function fetchWithResilience(
  url: string | URL,
  init: RequestInit = {},
  options: ResilientFetchOptions = {},
): Promise<Response> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_LLM_TIMEOUT_MS;
  const maxRetries = Math.max(0, options.maxRetries ?? DEFAULT_LLM_MAX_RETRIES);
  const retryBaseDelayMs = Math.max(0, options.retryBaseDelayMs ?? DEFAULT_LLM_RETRY_BASE_DELAY_MS);
  const fetchImpl = options.fetchImpl ?? fetch;
  const externalSignal = options.signal ?? init.signal ?? undefined;

  if (externalSignal?.aborted) {
    throw getAbortReason(externalSignal);
  }

  let lastError: unknown;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    if (externalSignal?.aborted) {
      throw getAbortReason(externalSignal);
    }

    const attemptHandle = createAttemptSignal(timeoutMs, externalSignal);
    try {
      options.onAttempt?.();
      const response = await fetchImpl(url, {
        ...init,
        // Güvenlik: 301/302 yönlendirme takibi x-api-key / api-key / x-goog-api-key başlıklarını
        // düz HTTP'ye veya başka bir sunucuya sızdırabilir; LLM istekleri yönlendirme takip etmez.
        redirect: init.redirect ?? 'error',
        signal: attemptHandle.signal,
      });

      if (!isRetryableHttpStatus(response.status) || attempt === maxRetries) {
        return response;
      }

      const retryAfterMs = parseRetryAfterMs(response);
      const delayMs = retryAfterMs ?? retryBaseDelayMs * 2 ** attempt;
      void response.body?.cancel().catch(() => {});
      await sleepWithAbort(delayMs, externalSignal);
    } catch (err) {
      lastError = err;
      if (externalSignal?.aborted || attemptHandle.isTimedOut() || isAbortError(err) || isTimeoutError(err)) {
        throw err;
      }
      if (attempt === maxRetries) {
        throw err;
      }
      const delayMs = retryBaseDelayMs * 2 ** attempt;
      await sleepWithAbort(delayMs, externalSignal);
    } finally {
      attemptHandle.cleanup();
    }
  }

  throw lastError instanceof Error ? lastError : new Error('LLM isteği başarısız oldu.');
}
