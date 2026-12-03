/**
 * Page Interceptor — Aktif test sekmesinin MAIN world'ünde çalışır.
 *
 * Neden MAIN world?
 * - Chrome'un sayfa üstünde çıkardığı rahatsız edici "started debugging this browser"
 *   uyarı bandını (chrome.debugger) tetiklemeden console.error, window.onerror ve
 *   yalnızca başarısız (status >= 400 / timeout / GraphQL error) fetch/XHR isteklerini yakalar.
 * - Başarılı 200 OK ve statik isteklerin body'si asla okunmaz (yalnızca gürültü sayacı artar).
 */

(() => {
  const win = window as unknown as Record<string, unknown>;
  if (win.__qaCopilotPageInstalled) return;
  win.__qaCopilotPageInstalled = true;

  const SENSITIVE_HEADER_RE = /^(?:authorization|proxy-authorization|cookie|set-cookie|x-api-key|x-auth-token|x-csrf-token)$/i;
  const MAX_BODY_CHARS = 2000;

  function nowTime(): string {
    return new Date().toTimeString().slice(0, 8);
  }

  function postToContent(kind: 'CONSOLE_ERROR' | 'NETWORK_ERROR' | 'NOISE_FILTERED', payload: unknown) {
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

  function hasGraphQlErrorText(text: string): boolean {
    const trimmed = text.trim();
    if (!trimmed.startsWith('{') || !trimmed.includes('"errors"')) return false;
    try {
      const parsed = JSON.parse(trimmed) as { errors?: unknown };
      return Array.isArray(parsed.errors) && parsed.errors.length > 0;
    } catch {
      return false;
    }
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

  // 1. console.error yakalama
  const origConsoleError = console.error.bind(console);
  console.error = (...args: unknown[]) => {
    postToContent('CONSOLE_ERROR', {
      id: `con-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: nowTime(),
      level: 'error',
      message: formatArgs(args) || 'console.error',
      source: window.location.pathname,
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
    const url =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;
    const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
    const requestHeaders = sanitizeHeaders(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    const requestBody = typeof init?.body === 'string' ? init.body.slice(0, MAX_BODY_CHARS) : undefined;

    try {
      const response = await origFetch(input, init);
      const durationMs = Math.round(performance.now() - started);

      let isError = response.status >= 400;
      let responseBody: string | undefined;

      const contentType = response.headers.get('content-type') ?? '';
      if (isError || (contentType.includes('application/json') && url.toLowerCase().includes('graphql'))) {
        try {
          const cloned = response.clone();
          const text = (await cloned.text()).slice(0, MAX_BODY_CHARS);
          if (!isError && hasGraphQlErrorText(text)) {
            isError = true;
          }
          if (isError) responseBody = text;
        } catch {
          // Body okunamazsa yalnızca durum koduyla devam et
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
        });
      } else {
        postToContent('NOISE_FILTERED', 1);
      }

      return response;
    } catch (err) {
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
      url: String(url),
    };
    return origOpen.call(this, method, url, async ?? true, username, password);
  };

  XMLHttpRequest.prototype.send = function (body?: Document | XMLHttpRequestBodyInit | null) {
    const meta = (this as unknown as Record<string, unknown>).__qcMeta as
      | { method: string; url: string }
      | undefined;
    const started = performance.now();

    this.addEventListener('loadend', () => {
      if (!meta) return;
      const durationMs = Math.round(performance.now() - started);
      if (this.status === 0 || this.status >= 400) {
        const resText =
          typeof this.responseText === 'string' ? this.responseText.slice(0, MAX_BODY_CHARS) : undefined;
        postToContent('NETWORK_ERROR', {
          id: `xhr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          timestamp: nowTime(),
          method: meta.method,
          url: meta.url,
          status: this.status,
          durationMs,
          requestBody: typeof body === 'string' ? body.slice(0, MAX_BODY_CHARS) : undefined,
          responseBody: resText,
        });
      } else {
        postToContent('NOISE_FILTERED', 1);
      }
    });

    return origSend.call(this, body);
  };
})();
