import type { NetworkError } from './schemas.js';

export interface NoiseFilterOptions {
  ignoredDomains?: string[];
  ignoredExtensions?: string[];
  keepSuccessfulRequests?: boolean;
  /**
   * İzin listesi: doluysa YALNIZCA bu kalıplardan biriyle eşleşen istekler takip edilir, diğerleri
   * (4xx/5xx dahil) gürültü sayılır. Kalıp biçimleri: `api.kurum.com` (alan adı + alt alanlar),
   * `api.kurum.com/v1/odeme` (alan adı + yol öneki), `localhost:3000`, `/api/v1` (her alan adında yol öneki).
   * Boş/verilmemiş liste = kısıt yok. `ignoredDomains` her zaman önceliklidir.
   */
  trackedEndpoints?: string[];
}

export const DEFAULT_IGNORED_DOMAINS = [
  'google-analytics.com',
  'googletagmanager.com',
  'doubleclick.net',
  'hotjar.com',
  'clarity.ms',
  'sentry.io',
];

export const DEFAULT_IGNORED_EXTENSIONS = [
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.webp',
  '.svg',
  '.ico',
  '.woff',
  '.woff2',
  '.ttf',
  '.css',
  '.map',
];

/**
 * GraphQL yanıtında errors[] var mı? Tek nesne ({errors:[...]}) ve batch (dizi) yanıtları desteklenir;
 * 200 OK içindeki GraphQL hataları gürültü sayılmaz.
 */
export function hasGraphQlErrors(body?: string): boolean {
  if (!body) return false;
  const trimmed = body.trim();
  if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) return false;
  try {
    const parsed: unknown = JSON.parse(trimmed);
    const hasErrors = (v: unknown): boolean =>
      typeof v === 'object' && v !== null && Array.isArray((v as { errors?: unknown }).errors) && (v as { errors: unknown[] }).errors.length > 0;
    return Array.isArray(parsed) ? parsed.some(hasErrors) : hasErrors(parsed);
  } catch {
    return false;
  }
}

function getHostnameAndPath(url: string): { hostname: string; pathname: string } {
  try {
    const u = new URL(url);
    return { hostname: u.hostname.toLowerCase(), pathname: u.pathname.toLowerCase() };
  } catch {
    const lower = url.toLowerCase().split('?')[0] ?? '';
    return { hostname: '', pathname: lower };
  }
}

/** Segment sınırına saygılı yol öneki eşleşmesi: `/api/v1` → `/api/v1` ve `/api/v1/x`, `/api/v10` değil. */
function pathMatchesPrefix(pathname: string, prefix: string): boolean {
  const p = prefix.replace(/\/+$/, '');
  return p === '' || pathname === p || pathname.startsWith(`${p}/`);
}

/**
 * URL, izin listesindeki kalıplardan biriyle eşleşiyor mu? Şema (`https://`), `*.` öneki, sorgu ve #parça
 * kalıptan atılır. Alan adı eşleşmesi tam ad veya alt alan (`kurum.com` → `api.kurum.com`) içindir;
 * kalıpta port varsa `host:port` ile karşılaştırılır. Ayrıştırılamayan URL hiçbir kalıpla eşleşmez.
 */
export function matchesTrackedEndpoint(url: string, patterns: readonly string[]): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  const hostname = parsed.hostname.toLowerCase();
  const hostPort = parsed.host.toLowerCase();
  const pathname = parsed.pathname.toLowerCase();

  return patterns.some((raw) => {
    const cleaned = raw
      .trim()
      .toLowerCase()
      .replace(/^[a-z][a-z0-9+.-]*:\/\//, '')
      .replace(/^\*\./, '')
      .replace(/[?#].*$/, '');
    if (cleaned.length === 0) return false;
    const slash = cleaned.indexOf('/');
    const hostPart = slash === -1 ? cleaned : cleaned.slice(0, slash);
    const pathPart = slash === -1 ? '' : cleaned.slice(slash);

    if (hostPart.length > 0) {
      const subject = hostPart.includes(':') ? hostPort : hostname;
      if (subject !== hostPart && !subject.endsWith(`.${hostPart}`)) return false;
    }
    return pathMatchesPrefix(pathname, pathPart);
  });
}

export function isNetworkFailure(req: Pick<NetworkError, 'status' | 'responseBody' | 'errorText'>): boolean {
  return req.status === 0 || req.status >= 400 || Boolean(req.errorText) || hasGraphQlErrors(req.responseBody);
}

/**
 * Bir ağ isteğinin gürültü (analytics, statik varlık, başarılı 2xx/3xx) olup olmadığını belirler.
 * 4xx/5xx hataları, network/timeout (status === 0) ve 200 OK içinde errors[] dönen GraphQL
 * yanıtları asla gürültü sayılmaz — izin listesi (`trackedEndpoints`) dışında kalanlar hariç:
 * kullanıcı yalnızca belirli servisleri izlemeyi seçtiyse diğerlerinin hataları da elenir.
 */
export function isNoisyNetworkRequest(
  req: Pick<NetworkError, 'url' | 'status' | 'responseBody' | 'errorText'>,
  options: NoiseFilterOptions = {},
): boolean {
  const ignoredDomains = options.ignoredDomains ?? DEFAULT_IGNORED_DOMAINS;
  const ignoredExtensions = options.ignoredExtensions ?? DEFAULT_IGNORED_EXTENSIONS;
  const { hostname, pathname } = getHostnameAndPath(req.url);

  if (hostname && ignoredDomains.some((d) => hostname === d || hostname.endsWith(`.${d}`))) {
    return true;
  }

  if (options.trackedEndpoints && options.trackedEndpoints.length > 0 && !matchesTrackedEndpoint(req.url, options.trackedEndpoints)) {
    return true;
  }

  if (isNetworkFailure(req)) {
    return false;
  }

  if (ignoredExtensions.some((ext) => pathname.endsWith(ext.toLowerCase()))) {
    return true;
  }

  return !options.keepSuccessfulRequests;
}

export function filterNetworkRequests(
  requests: NetworkError[],
  options: NoiseFilterOptions = {},
): { kept: NetworkError[]; filteredCount: number } {
  const kept: NetworkError[] = [];
  let filteredCount = 0;

  for (const req of requests) {
    if (isNoisyNetworkRequest(req, options)) {
      filteredCount++;
    } else {
      kept.push(req);
    }
  }

  return { kept, filteredCount };
}
