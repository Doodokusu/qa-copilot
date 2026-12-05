/**
 * Page Interceptor — Aktif test sekmesinin MAIN world'ünde çalışır.
 *
 * Neden MAIN world?
 * - Chrome'un sayfa üstünde çıkardığı rahatsız edici "started debugging this browser"
 *   uyarı bandını (chrome.debugger) tetiklemeden console.error, window.onerror ve
 *   yalnızca başarısız (status >= 400 / timeout / GraphQL error) fetch/XHR isteklerini yakalar.
 * - Başarılı 200 OK ve statik isteklerin body'si asla okunmaz (yalnızca gürültü sayacı artar).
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
} from './interceptor-utils.js';

(() => {
  const win = window as unknown as Record<string, unknown>;
  if (win.__qaCopilotPageInstalled) return;
  win.__qaCopilotPageInstalled = true;

  const SENSITIVE_HEADER_RE = /^(?:authorization|proxy-authorization|cookie|set-cookie|x-api-key|x-auth-token|x-csrf-token)$/i;
  const MAX_BODY_CHARS = CAPTURED_BODY_LIMIT_CHARS;

  function nowTime(): string {
    return new Date().toISOString();
  }

  function postToContent(kind: 'CONSOLE_ERROR' | 'NETWORK_ERROR' | 'NOISE_FILTERED' | 'NAVIGATE', payload: unknown) {
    try {
      window.postMessage({ source: 'qa-copilot-page', kind, payload }, '*');
    } catch {
      // Kısıtlı iframe/sayfa ortamında sessizce yoksay
    }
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
    });
  });

  window.addEventListener('unhandledrejection', (ev) => {
    const reason = ev.reason instanceof Error ? ev.reason.message : String(ev.reason ?? 'Unhandled Promise Rejection');
    postToContent('CONSOLE_ERROR', {
      id: `rej-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: nowTime(),
      level: 'error',
      message: `UnhandledRejection: ${reason}`.slice(0, 500),
      source: window.location.pathname,
    });
  });

  // 3. fetch sarmalayıcı (yalnızca hata alan veya GraphQL error dönen istekler)
  const origFetch = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const started = performance.now();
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
              requestHeaders,
              requestBody,
              responseBody,
              // Yalnızca izin listesindeki izleme kimlikleri; çapraz kaynaklı yanıtta tarayıcı gizlerse boş kalır
              responseHeaders: pickCorrelationHeaders((name) => response.headers.get(name)),
            });
          } else {
            postToContent('NOISE_FILTERED', 1);
          }
        })();
      } else {
        postToContent('NOISE_FILTERED', 1);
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

  XMLHttpRequest.prototype.open = function (
    method: string,
    url: string | URL,
    async?: boolean,
    username?: string | null,
    password?: string | null,
  ) {
    (this as unknown as Record<string, unknown>).__qcMeta = {
      method: method.toUpperCase(),
      url: absoluteUrl(String(url), window.location.href),
    };
    return origOpen.call(this, method, url, async ?? true, username, password);
  };

  XMLHttpRequest.prototype.send = function (body?: Document | XMLHttpRequestBodyInit | null) {
    const meta = (this as unknown as Record<string, unknown>).__qcMeta as
      | { method: string; url: string }
      | undefined;
    const started = performance.now();

    let aborted = false;
    this.addEventListener('abort', () => {
      aborted = true; // kullanıcı/uygulama iptali hata değildir
    });

    this.addEventListener('loadend', () => {
      // Dinleyici içindeki istisna window 'error' olayına sızıp sahte console hatası üretmesin
      try {
        if (!meta || aborted) return;
        const durationMs = Math.round(performance.now() - started);
        if (this.status === 0 || this.status >= 400) {
          postToContent('NETWORK_ERROR', {
            id: `xhr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            timestamp: nowTime(),
            method: meta.method,
            url: meta.url,
            status: this.status,
            durationMs,
            requestBody: serializeRequestBody(body, MAX_BODY_CHARS),
            responseBody: readXhrBody(this, MAX_BODY_CHARS),
            responseHeaders: pickCorrelationHeaders((name) => this.getResponseHeader(name)),
          });
        } else {
          postToContent('NOISE_FILTERED', 1);
        }
      } catch {
        // yakalama hatası sayfayı etkilemez
      }
    });

    return origSend.call(this, body);
  };
})();
