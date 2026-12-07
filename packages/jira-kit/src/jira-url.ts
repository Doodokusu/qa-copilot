const UNSAFE_URL_CHARACTER = /[\x00-\x1f\x7f\\]/;
const UNSAFE_PATH_ENCODING = /%(?:00|0[1-9a-f]|1[0-9a-f]|25|2f|5c|7f)/i;
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

export class JiraUrlError extends Error {}

function parseUrl(value: string, base?: string): URL | null {
  try {
    return new URL(value, base);
  } catch {
    return null;
  }
}

/** Jira ve ara sunucuya kimlik bilgisi gönderilmeden önce aynı URL kuralları kullanılır. */
export function normalizeJiraBaseUrl(raw: string, allowInsecureHttp = false): string {
  if (UNSAFE_URL_CHARACTER.test(raw)) throw new JiraUrlError('Geçersiz Jira adresi.');
  const text = raw.trim();
  if (!/^https?:\/\/[^/]/i.test(text) || /[?#]/.test(text)) {
    throw new JiraUrlError('Jira adresi sorgu veya parça içermeyen bir HTTP adresi olmalı.');
  }
  const url = parseUrl(text);
  if (!url || url.username || url.password || UNSAFE_PATH_ENCODING.test(url.pathname)) {
    throw new JiraUrlError('Geçersiz Jira adresi.');
  }
  if (url.protocol === 'http:' && !allowInsecureHttp && !LOOPBACK_HOSTS.has(url.hostname)) {
    throw new JiraUrlError('Jira adresinde HTTPS kullan.');
  }
  return url.origin + url.pathname.replace(/\/+$/, '');
}

const SEARCH_PARAMETERS = ['query', 'username', 'searchQuery', 'queryString', 'searchTerm', 'term', 'q'] as const;

export function resolveSameOriginRestUrl(baseUrl: string, rawUrl: string, query: string): URL {
  const invalid = () => new JiraUrlError('Alan arama adresi güvenlik sınırları dışında.');
  if (UNSAFE_URL_CHARACTER.test(rawUrl) || rawUrl.includes('#')) throw invalid();
  const base = new URL(baseUrl);
  const context = base.pathname.replace(/\/+$/, '');
  const restPath = context + '/rest/';
  const text = rawUrl.trim();
  const candidate = /^https?:\/\/[^/]/i.test(text)
    ? parseUrl(text)
    : text.startsWith('/rest/')
      ? parseUrl(context + text, base.origin)
      : text.startsWith(restPath) ? parseUrl(text, base.origin) : null;
  if (
    !candidate || candidate.origin !== base.origin || candidate.username || candidate.password ||
    !candidate.pathname.startsWith(restPath) || UNSAFE_PATH_ENCODING.test(candidate.pathname)
  ) throw invalid();

  const trailingParameter = /[?&]([a-z][a-z0-9_-]*)=$/i.exec(text)?.[1];
  const parameter = SEARCH_PARAMETERS.find((key) => candidate.searchParams.has(key)) ?? trailingParameter ?? 'query';
  candidate.searchParams.set(parameter, query);
  return candidate;
}
