import type { NetworkError } from './schemas.js';

export interface NoiseFilterOptions {
  ignoredDomains?: string[];
  ignoredExtensions?: string[];
  keepSuccessfulRequests?: boolean;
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

/**
 * Bir ağ isteğinin gürültü (analytics, statik varlık, başarılı 2xx/3xx) olup olmadığını belirler.
 * 4xx/5xx hataları, network/timeout (status === 0) ve 200 OK içinde errors[] dönen GraphQL
 * yanıtları asla gürültü sayılmaz.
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

  const isErrorStatus =
    req.status === 0 || req.status >= 400 || Boolean(req.errorText) || hasGraphQlErrors(req.responseBody);

  if (isErrorStatus) {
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
