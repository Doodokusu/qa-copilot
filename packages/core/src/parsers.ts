import { filterNetworkRequests, type NoiseFilterOptions } from './noise-filter.js';
import type { ConsoleError, NetworkError } from './schemas.js';

/**
 * Shell benzeri tırnaklı token ayrıştırıcı (cURL komutları için).
 */
function tokenizeShell(input: string): string[] {
  const normalized = input.replace(/\\\r?\n/g, ' ').trim();
  const tokens: string[] = [];
  let current = '';
  let quote: "'" | '"' | null = null;

  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized[i]!;
    if (quote) {
      if (ch === '\\' && quote === '"' && i + 1 < normalized.length) {
        current += normalized[++i];
      } else if (ch === quote) {
        quote = null;
      } else {
        current += ch;
      }
    } else if (ch === "'" || ch === '"') {
      quote = ch;
    } else if (/\s/.test(ch)) {
      if (current.length > 0) {
        tokens.push(current);
        current = '';
      }
    } else {
      current += ch;
    }
  }
  if (current.length > 0) tokens.push(current);
  return tokens;
}

export interface ParsedCurlRequest {
  method: string;
  url: string;
  headers: Record<string, string>;
  body?: string;
}

/**
 * Ham cURL komutunu yapısal HTTP isteğine dönüştürür.
 */
export function parseCurl(raw: string): ParsedCurlRequest {
  const tokens = tokenizeShell(raw);
  if (tokens.length === 0 || tokens[0]?.toLowerCase() !== 'curl') {
    throw new Error('Geçerli bir cURL komutu bulunamadı (komut "curl" ile başlamalıdır).');
  }

  let method: string | undefined;
  let url = '';
  const headers: Record<string, string> = {};
  const bodyParts: string[] = [];

  for (let i = 1; i < tokens.length; i++) {
    const tok = tokens[i]!;
    if ((tok === '-X' || tok === '--request') && i + 1 < tokens.length) {
      method = tokens[++i]!.toUpperCase();
    } else if ((tok === '-H' || tok === '--header') && i + 1 < tokens.length) {
      const headerStr = tokens[++i]!;
      const colonIdx = headerStr.indexOf(':');
      if (colonIdx > 0) {
        const key = headerStr.slice(0, colonIdx).trim();
        const val = headerStr.slice(colonIdx + 1).trim();
        headers[key] = val;
      }
    } else if (
      (tok === '-d' || tok === '--data' || tok === '--data-raw' || tok === '--data-binary') &&
      i + 1 < tokens.length
    ) {
      bodyParts.push(tokens[++i]!);
    } else if (tok === '--url' && i + 1 < tokens.length) {
      url = tokens[++i]!;
    } else if (!tok.startsWith('-') && !url && /^https?:\/\//i.test(tok)) {
      url = tok;
    }
  }

  if (!url) {
    throw new Error('cURL komutu içinde geçerli bir HTTP/HTTPS URL bulunamadı.');
  }

  const body = bodyParts.length > 0 ? bodyParts.join('&') : undefined;
  const resolvedMethod = method ?? (body ? 'POST' : 'GET');

  return body !== undefined
    ? { method: resolvedMethod, url, headers, body }
    : { method: resolvedMethod, url, headers };
}

interface HarHeader {
  name: string;
  value: string;
}

interface HarEntry {
  startedDateTime?: string;
  time?: number;
  request?: {
    method?: string;
    url?: string;
    headers?: HarHeader[];
    postData?: { text?: string };
  };
  response?: {
    status?: number;
    statusText?: string;
    headers?: HarHeader[];
    content?: { text?: string };
  };
}

function headerListToMap(headers?: HarHeader[]): Record<string, string> | undefined {
  if (!headers || headers.length === 0) return undefined;
  const map: Record<string, string> = {};
  for (const h of headers) {
    if (h.name) map[h.name] = h.value ?? '';
  }
  return map;
}

/**
 * HAR 1.2 JSON içeriğini ayrıştırır, gürültüyü eler ve ilgili hatalı ağ isteklerini döndürür.
 */
export function parseHar(
  rawJson: string,
  options: NoiseFilterOptions = {},
): { errors: NetworkError[]; filteredCount: number } {
  let parsed: { log?: { entries?: HarEntry[] } };
  try {
    parsed = JSON.parse(rawJson) as { log?: { entries?: HarEntry[] } };
  } catch {
    throw new Error('HAR dosyası geçerli JSON formatında değil.');
  }

  const entries = parsed.log?.entries;
  if (!Array.isArray(entries)) {
    throw new Error('HAR dosyasında log.entries dizisi bulunamadı.');
  }

  // Bozuk girdiler (null, url'siz) tüm HAR'ı düşürmesin; geçersiz status şemayı bozmasın (0..599)
  const validStatus = (n: unknown): number =>
    typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 599 ? n : 0;

  const normalized: NetworkError[] = entries
    .map((entry, idx) => ({ entry, idx }))
    .filter(({ entry }) => entry && typeof entry === 'object' && typeof entry.request?.url === 'string' && entry.request.url.length > 0)
    .map(({ entry, idx }) => {
      const reqHeaders = headerListToMap(entry.request?.headers);
      const resHeaders = headerListToMap(entry.response?.headers);
      const item: NetworkError = {
        id: `har-${idx + 1}`,
        timestamp: entry.startedDateTime ?? new Date(0).toISOString(),
        method: (entry.request?.method ?? 'GET').toUpperCase(),
        url: entry.request?.url ?? '',
        status: validStatus(entry.response?.status),
      };
      if (typeof entry.time === 'number' && entry.time >= 0) item.durationMs = Math.round(entry.time);
      if (reqHeaders) item.requestHeaders = reqHeaders;
      if (entry.request?.postData?.text) item.requestBody = entry.request.postData.text;
      if (resHeaders) item.responseHeaders = resHeaders;
      if (entry.response?.content?.text) item.responseBody = entry.response.content.text;
      if (item.status === 0 && entry.response?.statusText) item.errorText = entry.response.statusText;
      return item;
    });

  const { kept, filteredCount } = filterNetworkRequests(normalized, options);
  return { errors: kept, filteredCount };
}

const LOGCAT_ERROR_RE =
  /(?:\s[EF]\/|^[EF]\/|FATAL EXCEPTION|Exception:|Error:|SIGABRT|EXC_BAD_ACCESS|CrashReport)/i;
const STACK_LINE_RE = /^\s*(?:at\s+|Caused by:|\.\.\.\s+\d+\s+more|#\d+\s+0x)/i;

/**
 * Android Logcat veya iOS Crash log metninden yalnızca hata/crash satırlarını ve stack trace
 * bağlamını ayıklar; bilgilendirici (I/D/V) gürültü satırlarını eler.
 */
export function parseLogcat(raw: string): { errors: ConsoleError[]; filteredLines: number } {
  const lines = raw.split(/\r?\n/);
  const errors: ConsoleError[] = [];
  let filteredLines = 0;
  let current: ConsoleError | null = null;
  let stackBuffer: string[] = [];

  const flush = () => {
    if (!current) return;
    if (stackBuffer.length > 0) {
      current.stack = stackBuffer.join('\n');
    }
    errors.push(current);
    current = null;
    stackBuffer = [];
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      flush();
      continue;
    }

    if (current && STACK_LINE_RE.test(rawLine)) {
      stackBuffer.push(line);
      continue;
    }

    if (LOGCAT_ERROR_RE.test(line)) {
      flush();
      const timeMatch = line.match(/^(\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2}\.\d{3})/);
      current = {
        id: `log-${errors.length + 1}`,
        timestamp: timeMatch?.[1] ?? '00:00:00',
        level: 'error',
        message: line,
        source: 'device-log',
      };
    } else {
      flush();
      filteredLines++;
    }
  }
  flush();

  return { errors, filteredLines };
}
