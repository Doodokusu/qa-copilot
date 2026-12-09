/**
 * Page Interceptor — Aktif test sekmesinin MAIN world'ünde çalışır.
 *
 * Neden MAIN world?
 * - Chrome'un sayfa üstünde çıkardığı rahatsız edici "started debugging this browser"
 *   uyarı bandını (chrome.debugger) tetiklemeden konsol hatalarını ve fetch/XHR isteklerini yakalar.
 * - Başarılı çağrılardan yalnızca adres, metot, durum ve süre aktarılır.
 */

import {
  CAPTURED_BODY_LIMIT_CHARS,
  absoluteUrl,
  inspectResponseBodyForErrors,
  isAbortError,
  pickCorrelationHeaders,
  readXhrBody,
  serializeRequestBody,
  shouldInspectForGraphQl,
  stackFromArgs,
  stackFromError,
} from './interceptor-utils.js';
import { networkRequestAddress, type NetworkRequest } from '@qa-copilot/core';
import type { PageBridgeEvent } from './messages.js';

(() => {
  const win = window as unknown as Record<string, unknown>;
  if (win.__qaCopilotPageInstalled) return;
  win.__qaCopilotPageInstalled = true;

  const SENSITIVE_HEADER_RE = /^(?:authorization|proxy-authorization|cookie|set-cookie|x-api-key|x-auth-token|x-csrf-token)$/i;
  const MAX_BODY_CHARS = CAPTURED_BODY_LIMIT_CHARS;

  function nowTime(): string {
    return new Date().toISOString();
  }

  function postToContent(kind: PageBridgeEvent['kind'], payload: unknown) {
    try {
      window.postMessage({ source: 'qa-copilot-page', kind, payload }, '*');
    } catch {
      // Kısıtlı iframe/sayfa ortamında sessizce yoksay
    }
  }

  function postCompletedRequest(request: Pick<NetworkRequest, 'url' | 'method' | 'status' | 'durationMs' | 'timestamp'>) {
    const url = networkRequestAddress(request.url);
    if (!url || request.status < 200 || request.status >= 400) {
      postToContent('NOISE_FILTERED', 1);
      return;
    }
    postToContent('NETWORK_REQUEST', {
      ...request,
      url,
    });
  }

  function sanitizeHeaders(input?: HeadersInit): Record<string, string> | undefined {
    if (!input) return undefined;
    const out: Record<string, string> = {};
    try {
      const headers = new Headers(input);
      headers.forEach((value, key) => {
        out[key] = SENSITIVE_HEADER_RE.test(key) ? '[REDACTED:HEADER_CAPTURED]' : value.slice(0, 200);
      });
    } catch {
      return undefined;
    }
    return Object.keys(out).length > 0 ? out : undefined;
  }

  function formatArgs(args: unknown[]): string {
    return args
      .map((a) => {
        if (a instanceof Error) return a.message;
        if (typeof a === 'string') return a;
        try {
          return JSON.stringify(a);
        } catch {
          return String(a);
        }
      })
      .join(' ')
      .slice(0, 600);
  }

  // 0. SPA gezintisi: history.pushState/replaceState MAIN world'de sarmalanır (ISOLATED world göremez)
  for (const method of ['pushState', 'replaceState'] as const) {
    const original = history[method].bind(history);
    history[method] = (data: unknown, unused: string, url?: string | URL | null) => {
      const result = original(data, unused, url);
      postToContent('NAVIGATE', window.location.href);
      return result;
    };
  }

  // 1. console.error yakalama
  const origConsoleError = console.error.bind(console);
  console.error = (...args: unknown[]) => {
    postToContent('CONSOLE_ERROR', {
      id: `con-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: nowTime(),
      level: 'error',
      message: formatArgs(args) || 'console.error',
      source: window.location.pathname,
      stack: stackFromArgs(args, 2000),
    });
    origConsoleError(...args);
  };

  // 2. Yakalanmamış runtime & Promise hataları
  window.addEventListener('error', (ev) => {
    postToContent('CONSOLE_ERROR', {
      id: `err-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: nowTime(),
      level: 'error',
      message: (ev.message || 'Unhandled Error').slice(0, 500),
      source: ev.filename ? ev.filename.split('/').pop() : undefined,
      line: ev.lineno || undefined,
      stack: stackFromError(ev.error, 2000),
    });
  });

  window.addEventListener('unhandledrejection', (ev) => {
    const reason = formatArgs([ev.reason ?? 'Unhandled Promise Rejection']) || 'Unhandled Promise Rejection';
    postToContent('CONSOLE_ERROR', {
      id: `rej-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: nowTime(),
      level: 'error',
      message: `UnhandledRejection: ${reason}`.slice(0, 500),
      source: window.location.pathname,
      stack: stackFromError(ev.reason, 2000),
    });
  });

  // 3. fetch sarmalayıcı
  const origFetch = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const started = performance.now();
    const timestamp = nowTime();
    const url = absoluteUrl(
      typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url,
      window.location.href,
    );
    const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
    const requestHeaders = sanitizeHeaders(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    const requestBody = serializeRequestBody(init?.body, MAX_BODY_CHARS);

    try {
      const response = await origFetch(input, init);
      const durationMs = Math.round(performance.now() - started);

      const isHttpError = response.status >= 400;
      const contentType = response.headers.get('content-type') ?? '';
      const shouldReadBody = isHttpError || shouldInspectForGraphQl(method, url, contentType);

      if (shouldReadBody) {
        // Klonu senkron al ve yanıtı host uygulamaya HEMEN döndür (streaming/POST blokajı yok)
        let cloned: Response | null = null;
        try {
          cloned = response.clone();
        } catch {
          cloned = null;
        }

        void (async () => {
          let isError = isHttpError;
          let responseBody: string | undefined;
          if (cloned) {
            try {
              const rawText = await cloned.text();
              const inspected = inspectResponseBodyForErrors(rawText, isHttpError, MAX_BODY_CHARS);
              isError = inspected.isError;
              responseBody = inspected.responseBody;
            } catch {
              // Gövde okunamazsa yalnızca durum koduyla devam et
            }
          }

          if (isError) {
            postToContent('NETWORK_ERROR', {
              id: `net-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              timestamp: nowTime(),
              method,
              url,
              status: response.status,
              durationMs,
              ...(isHttpError ? {} : { errorText: 'GraphQL errors' }),
              requestHeaders,
              requestBody,
              responseBody,
              // Yalnızca izin listesindeki izleme kimlikleri; çapraz kaynaklı yanıtta tarayıcı gizlerse boş kalır
              responseHeaders: pickCorrelationHeaders((name) => response.headers.get(name)),
            });
          } else {
            postCompletedRequest({ method, url, status: response.status, durationMs, timestamp });
          }
        })();
      } else {
        postCompletedRequest({ method, url, status: response.status, durationMs, timestamp });
      }

      return response;
    } catch (err) {
      // İptal edilen istek (AbortController, SPA rota değişimi, typeahead) hata değildir
      if (isAbortError(err)) throw err;
      const durationMs = Math.round(performance.now() - started);
      postToContent('NETWORK_ERROR', {
        id: `net-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: nowTime(),
        method,
        url,
        status: 0,
        durationMs,
        requestHeaders,
        requestBody,
        errorText: err instanceof Error ? err.message : 'Network error',
      });
      throw err;
    }
  };

  // 4. XMLHttpRequest sarmalayıcı
  const origOpen = XMLHttpRequest.prototype.open;
  const origSend = XMLHttpRequest.prototype.send;
  const xhrRequests = new WeakMap<XMLHttpRequest, { method: string; url: string; cleanup?: () => void }>();
  const completionEvents = ['load', 'error', 'timeout', 'abort'] as const;

  XMLHttpRequest.prototype.open = function (
    method: string,
    url: string | URL,
    async?: boolean,
    username?: string | null,
    password?: string | null,
  ) {
    const previous = xhrRequests.get(this);
    const request = {
      method: method.toUpperCase(),
      url: absoluteUrl(String(url), window.location.href),
    };
    xhrRequests.set(this, request);
    try {
      const opened = origOpen.call(this, method, url, async ?? true, username, password);
      previous?.cleanup?.();
      return opened;
    } catch (error) {
      if (xhrRequests.get(this) === request) {
        if (previous) xhrRequests.set(this, previous);
        else xhrRequests.delete(this);
      }
      throw error;
    }
  };

  XMLHttpRequest.prototype.send = function (body?: Document | XMLHttpRequestBodyInit | null) {
    const meta = xhrRequests.get(this);
    if (!meta || meta.cleanup) return origSend.call(this, body);
    const started = performance.now();
    const timestamp = nowTime();

    const cleanup = () => {
      for (const type of completionEvents) this.removeEventListener(type, onCompletion, true);
      delete meta.cleanup;
    };
    const onCompletion = (event: Event) => {
      cleanup();
      if (event.type === 'abort' || xhrRequests.get(this) !== meta) return;
      try {
        const status = this.status;
        const durationMs = Math.round(performance.now() - started);
        if (status === 0 || status >= 400) {
          postToContent('NETWORK_ERROR', {
            id: `xhr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            timestamp: nowTime(),
            method: meta.method,
            url: meta.url,
            status,
            durationMs,
            requestBody: serializeRequestBody(body, MAX_BODY_CHARS),
            responseBody: readXhrBody(this, MAX_BODY_CHARS),
            responseHeaders: pickCorrelationHeaders((name) => this.getResponseHeader(name)),
          });
        } else {
          postCompletedRequest({ method: meta.method, url: meta.url, status, durationMs, timestamp });
        }
      } catch {
        // yakalama hatası sayfayı etkilemez
      }
    };
    // Sayfanın tamamlanma dinleyicileri XHR'ı yeniden açmadan önce sonucu oku.
    for (const type of completionEvents) this.addEventListener(type, onCompletion, true);
    meta.cleanup = cleanup;

    try {
      return origSend.call(this, body);
    } catch (error) {
      cleanup();
      throw error;
    }
  };
})();
