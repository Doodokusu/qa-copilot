import { filterNetworkRequests, hasGraphQlErrors, isNetworkFailure, isNoisyNetworkRequest, type NoiseFilterOptions } from './noise-filter.js';
import { describeBrowserEnvironment } from './browser-env.js';
import { MAX_NETWORK_RESPONSE_PREVIEW_CHARS, networkRequestAddress } from './network-request.js';
import { NetworkRequestSchema, type ConsoleError, type NetworkError, type NetworkRequest } from './schemas.js';
import { MAX_REQUEST_TIMINGS, type RequestTiming } from './performance.js';

/** ANSI-C ($'...') kaçış dizisini çözer; i, ters eğik çizginin indeksidir. Çözülen metin ve yeni indeksi döner. */
function decodeAnsiCEscape(src: string, i: number): { text: string; next: number } {
  const c = src[i + 1];
  const simple: Record<string, string> = { n: '\n', t: '\t', r: '\r', a: '\x07', b: '\b', f: '\f', v: '\v', e: '\x1b', E: '\x1b', '\\': '\\', "'": "'", '"': '"', '?': '?' };
  if (c === undefined) return { text: '\\', next: i + 1 };
  if (c in simple) return { text: simple[c]!, next: i + 2 };
  if (c === 'x') {
    const hex = /^[0-9a-fA-F]{1,2}/.exec(src.slice(i + 2, i + 4))?.[0];
    if (hex) return { text: String.fromCharCode(parseInt(hex, 16)), next: i + 2 + hex.length };
  }
  if (c === 'u' || c === 'U') {
    const max = c === 'u' ? 4 : 8;
    const hex = new RegExp(`^[0-9a-fA-F]{1,${max}}`).exec(src.slice(i + 2, i + 2 + max))?.[0];
    if (hex) {
      const cp = parseInt(hex, 16);
      if (cp <= 0x10ffff) return { text: String.fromCodePoint(cp), next: i + 2 + hex.length };
    }
  }
  const oct = /^[0-7]{1,3}/.exec(src.slice(i + 1, i + 4))?.[0];
  if (oct) return { text: String.fromCharCode(parseInt(oct, 8)), next: i + 1 + oct.length };
  return { text: `\\${c}`, next: i + 2 };
}

/**
 * Shell benzeri tırnaklı token ayrıştırıcı (cURL komutları için): '...', "...", $'...' (ANSI-C; Chrome
 * gövdede ', \n veya ASCII dışı karakter olduğunda bu biçimi üretir) ve satır sonu devamı (\).
 * Tırnak dışında cmd.exe tırnak başlangıcı veya satır devamı görülürse ayrıştırma Windows'a bırakılır.
 */
function tokenizeShell(input: string): string[] | null {
  const normalized = input.replace(/\\\r?\n/g, ' ').trim();
  const tokens: string[] = [];
  let current = '';
  let started = false;
  let quote: "'" | '"' | '$' | null = null;

  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized[i]!;
    if (quote === '$') {
      if (ch === '\\') {
        const { text, next } = decodeAnsiCEscape(normalized, i);
        current += text;
        i = next - 1;
      } else if (ch === "'") {
        quote = null;
      } else {
        current += ch;
      }
    } else if (quote) {
      if (ch === '\\' && quote === '"' && i + 1 < normalized.length) {
        current += normalized[++i];
      } else if (ch === quote) {
        quote = null;
      } else {
        current += ch;
      }
    } else if (ch === '$' && normalized[i + 1] === "'") {
      quote = '$';
      started = true;
      i++;
    } else if (ch === '\\' && i + 1 < normalized.length) {
      // POSIX: tırnak dışında ters eğik çizgi sonraki karakteri düz karakter yapar (`'it'\''s'` → it's)
      current += normalized[++i];
      started = true;
    } else if (ch === '^' && (
      (normalized[i + 1] === '"' && (!started || normalized[i - 1] === '='))
      || normalized[i + 1] === '\n'
      || (normalized[i + 1] === '\r' && normalized[i + 2] === '\n')
    )) {
      return null;
    } else if (ch === "'" || ch === '"') {
      quote = ch;
      started = true;
    } else if (/\s/.test(ch)) {
      if (started) {
        tokens.push(current);
        current = '';
        started = false;
      }
    } else {
      current += ch;
      started = true;
    }
  }
  if (started) tokens.push(current);
  return tokens;
}

/**
 * Windows cmd çıktısını iki katmanda çözer: (1) cmd.exe — gerçek tırnak dışında `^x` → `x`, `^`+satır sonu
 * devamdır (ardından boş satır gelirse gövde içi satır sonu kalır); (2) MS C çalışma zamanı argv kuralları — boşluk bölücüdür,
 * `"` kipi açıp kapar, `\"` düz tırnaktır. Gerçek tırnak içinde `^` düz karakterdir (cmd orada kaçış tanımaz).
 */
function tokenizeWindowsCmd(input: string): string[] {
  const src = input.replace(/\r\n/g, '\n').trim();

  // Katman 1: cmd.exe
  let flat = '';
  let cmdQuote = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]!;
    if (ch === '"') {
      cmdQuote = !cmdQuote;
      flat += ch;
    } else if (ch === '^' && !cmdQuote) {
      const next = src[i + 1];
      if (next === undefined) break;
      if (next === '\n') {
        // `^`+LF devam; ardından gelen boş satırın LF'si kendiliğinden kalır (tırnak içi gerçek satır sonu)
        i += 1;
      } else {
        flat += next; // `^"` burada düz `"` olur ve cmd tırnak durumunu değiştirmez
        i += 1;
      }
    } else {
      flat += ch;
    }
  }

  // Katman 2: argv ayrıştırma
  const tokens: string[] = [];
  let current = '';
  let started = false;
  let inQuote = false;
  for (let i = 0; i < flat.length; i++) {
    const ch = flat[i]!;
    if (ch === '\\') {
      let n = 0;
      while (flat[i] === '\\') {
        n++;
        i++;
      }
      if (flat[i] === '"') {
        current += '\\'.repeat(Math.floor(n / 2));
        if (n % 2 === 1) {
          current += '"';
        } else {
          inQuote = !inQuote;
        }
      } else {
        current += '\\'.repeat(n);
        i--;
      }
      started = true;
    } else if (ch === '"') {
      inQuote = !inQuote;
      started = true;
    } else if (!inQuote && /\s/.test(ch)) {
      if (started) {
        tokens.push(current);
        current = '';
        started = false;
      }
    } else {
      current += ch;
      started = true;
    }
  }
  if (started) tokens.push(current);
  return tokens;
}

export interface ParsedCurlRequest {
  method: string;
  url: string;
  headers: Record<string, string>;
  body?: string;
  /** Okunamayan girdiler (örn. -d @dosya) için kullanıcıya gösterilebilir uyarılar. */
  warnings?: string[];
}

/** Değeri sonraki token'dan okunan, ancak bizim kullanmadığımız (URL sanılmaması gereken) bayraklar. */
const SKIPPED_FLAGS_WITH_VALUE = new Set([
  '-o', '--output', '-m', '--max-time', '--connect-timeout', '--retry', '--retry-delay', '-x', '--proxy',
  '--proxy-user', '--cacert', '--cert', '--key', '-w', '--write-out', '--resolve', '--interface',
  '--limit-rate', '-T', '--upload-file', '-c', '--cookie-jar', '-D', '--dump-header', '-K', '--config', '--max-redirs',
]);

function utf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}

const HTTP_SCHEME_RE = /^https?:\/\//i;
const CURL_HOST_RE = /^(?:\[[a-f\d:.]+\]|[a-z\d][a-z\d._-]*)(?::\d+)?(?:[/?#]\S*)?$/i;

function normalizeCurlUrl(value: string): string | undefined {
  const url = HTTP_SCHEME_RE.test(value) ? value : CURL_HOST_RE.test(value) ? `http://${value}` : '';
  if (!url) return undefined;
  try {
    new URL(url);
    return url;
  } catch {
    return undefined;
  }
}

/**
 * Ham cURL komutunu yapısal HTTP isteğine dönüştürür (Chrome/Firefox "Copy as cURL" dahil).
 * Desteklenen: -X/-XPOST, -H, -d/--data*, --data-urlencode, --json, -F, -G, -I, -b, -u, -A, -e, --url.
 * Windows cmd (`^` kaçışlı "Copy as cURL (cmd)") ve POSIX (bash) biçimleri otomatik ayırt edilir.
 */
export function parseCurl(raw: string): ParsedCurlRequest {
  const tokens = tokenizeShell(raw) ?? tokenizeWindowsCmd(raw);
  if (tokens.length === 0 || tokens[0]?.toLowerCase() !== 'curl') {
    throw new Error('Geçerli bir cURL komutu bulunamadı (komut "curl" ile başlamalıdır).');
  }

  let method: string | undefined;
  let url = '';
  let inferredUrl: string | undefined;
  let headMode = false;
  let getMode = false;
  const headers: Record<string, string> = {};
  const dataParts: string[] = [];
  const formParts: string[] = [];
  let jsonUsed = false;
  const warnings: string[] = [];

  const addHeader = (name: string, value: string) => {
    const existing = Object.keys(headers).find((k) => k.toLowerCase() === name.toLowerCase());
    if (existing) {
      headers[existing] = `${headers[existing]}${existing.toLowerCase() === 'cookie' ? '; ' : ', '}${value}`;
    } else {
      headers[name] = value;
    }
  };
  const hasHeader = (name: string) => Object.keys(headers).some((k) => k.toLowerCase() === name.toLowerCase());

  let i = 1;
  /** Bayrağın değerini döndürür: `-Hval`, `--header=val` veya sonraki token. Eşleşmezse null. */
  const optionValue = (tok: string, short: string | null, long: string | null): string | null => {
    if ((short && tok === short) || (long && tok === long)) return i + 1 < tokens.length ? tokens[++i]! : '';
    if (short && tok.length > 2 && tok.startsWith(short) && !tok.startsWith('--')) return tok.slice(2);
    if (long && tok.startsWith(`${long}=`)) return tok.slice(long.length + 1);
    return null;
  };

  for (; i < tokens.length; i++) {
    const tok = tokens[i]!;
    let v: string | null;

    if (tok === '-G' || tok === '--get') getMode = true;
    else if (tok === '-I' || tok === '--head') headMode = true;
    else if ((v = optionValue(tok, '-X', '--request')) !== null) method = v.toUpperCase();
    else if ((v = optionValue(tok, '-H', '--header')) !== null) {
      const colonIdx = v.indexOf(':');
      if (colonIdx > 0) addHeader(v.slice(0, colonIdx).trim(), v.slice(colonIdx + 1).trim());
    } else if ((v = optionValue(tok, null, '--data-urlencode')) !== null) {
      if (/^[^=@]*@/.test(v) && !v.includes('=')) {
        warnings.push(`--data-urlencode dosya referansı okunamadı: ${v}`);
      } else {
        const eq = v.indexOf('=');
        dataParts.push(eq === -1 ? encodeURIComponent(v) : `${v.slice(0, eq) ? `${v.slice(0, eq)}=` : ''}${encodeURIComponent(v.slice(eq + 1))}`);
      }
    } else if ((v = optionValue(tok, null, '--json')) !== null) {
      jsonUsed = true;
      dataParts.push(v);
    } else if (
      (v = optionValue(tok, '-d', '--data')) !== null ||
      (v = optionValue(tok, null, '--data-raw')) !== null ||
      (v = optionValue(tok, null, '--data-binary')) !== null ||
      (v = optionValue(tok, null, '--data-ascii')) !== null
    ) {
      if (v.startsWith('@') && !/^--data-raw/.test(tok)) warnings.push(`Dosyadan gelen gövde okunamadı: ${v.slice(1)}`);
      else dataParts.push(v);
    } else if ((v = optionValue(tok, '-F', '--form')) !== null) formParts.push(v);
    else if ((v = optionValue(tok, '-b', '--cookie')) !== null) {
      if (v.includes('=')) addHeader('Cookie', v);
      else if (v) warnings.push(`Cookie dosyası okunamadı: ${v}`);
    } else if ((v = optionValue(tok, '-u', '--user')) !== null) {
      addHeader('Authorization', `Basic ${utf8ToBase64(v.includes(':') ? v : `${v}:`)}`);
    } else if ((v = optionValue(tok, '-A', '--user-agent')) !== null) addHeader('User-Agent', v);
    else if ((v = optionValue(tok, '-e', '--referer')) !== null) addHeader('Referer', v);
    else if ((v = optionValue(tok, null, '--url')) !== null) url = v;
    else if (SKIPPED_FLAGS_WITH_VALUE.has(tok)) i++;
    else if (!tok.startsWith('-') && !url) {
      if (HTTP_SCHEME_RE.test(tok)) url = tok;
      else inferredUrl ??= normalizeCurlUrl(tok);
    }
  }

  url = (url ? normalizeCurlUrl(url) : inferredUrl) ?? '';
  if (!url) {
    throw new Error('cURL komutu içinde geçerli bir HTTP/HTTPS URL bulunamadı.');
  }

  if (jsonUsed) {
    if (!hasHeader('Content-Type')) addHeader('Content-Type', 'application/json');
    if (!hasHeader('Accept')) addHeader('Accept', 'application/json');
  }

  let body: string | undefined;
  if (getMode && dataParts.length > 0) {
    url += `${url.includes('?') ? '&' : '?'}${dataParts.join('&')}`;
  } else if (dataParts.length > 0) {
    body = dataParts.join('&');
  } else if (formParts.length > 0) {
    body = `multipart/form-data: ${formParts.join('; ')}`;
  }

  const resolvedMethod = method ?? (headMode ? 'HEAD' : getMode ? 'GET' : body !== undefined ? 'POST' : 'GET');

  const result: ParsedCurlRequest = { method: resolvedMethod, url, headers };
  if (body !== undefined) result.body = body;
  if (warnings.length > 0) result.warnings = warnings;
  return result;
}

interface HarHeader {
  name: string;
  value: string;
}

interface HarContent {
  text?: string;
  encoding?: string;
}

interface HarEntry {
  startedDateTime?: string;
  time?: number;
  _error?: string;
  _failureText?: string;
  request?: {
    method?: string;
    url?: string;
    headers?: HarHeader[];
    postData?: { text?: string; params?: Array<{ name?: string; value?: string }> };
  };
  response?: {
    status?: unknown;
    statusText?: string;
    _error?: string;
    headers?: HarHeader[];
    content?: HarContent;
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

/** HAR içerik metnini çözer: base64 → UTF-8; geçersiz base64 ham kalır, ikili içerik özetlenir. */
function decodeHarContent(content?: HarContent): string | undefined {
  const text = content?.text;
  if (!text) return undefined;
  if (content.encoding !== 'base64') return text;
  let binary: string;
  try {
    binary = atob(text);
  } catch {
    return text;
  }
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return `[ikili içerik: ${bytes.length} bayt]`;
  }
}

function truncateText(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max)}\n…[kırpıldı: ${text.length - max} karakter]`;
}

export interface HarLimits {
  /** Döndürülecek en fazla hata sayısı (en son N tutulur; halka tampon ile aynı mantık). Varsayılan 100. */
  maxErrors?: number;
  /** İstek/yanıt gövdesi başına en fazla karakter. Varsayılan 50.000. */
  maxBodyChars?: number;
  /** Seçilebilir başarılı HTTP çağrılarının sayısı. Varsayılan 0. */
  maxSuccessfulRequests?: number;
}

/** HAR'ı kaydeden tarayıcı ve sayfa: panelin değil, kaydın kaynağının ortamı. Bulunamayan alan yoktur. */
export interface HarSourceEnvironment {
  browser?: string;
  os?: string;
  url?: string;
}

export interface HarParseResult {
  errors: NetworkError[];
  networkRequests: NetworkRequest[];
  /** HAR'ın kendisinden okunan kaynak ortam (User-Agent, istemci ipuçları, log.browser, sayfa adresi). */
  sourceEnvironment: HarSourceEnvironment;
  filteredCount: number;
  /** Sınır yüzünden dışarıda bırakılan hata sayısı. */
  truncatedErrors: number;
  /** Bozuk (null, url'siz) olduğu için atlanan girdi sayısı. */
  skippedEntries: number;
  /** Gürültü olmayan isteklerin süreleri (performans kanıtı için; adres sorgusuz, gövde yok). */
  requestTimings: RequestTiming[];
}

/**
 * HAR 1.2 JSON içeriğini ayrıştırır, gürültüyü eler ve ilgili hatalı ağ isteklerini döndürür.
 * Bozuk girdiler atlanır (tüm HAR düşmez), status şemaya (0..599) uydurulur, base64 gövdeler çözülür,
 * Chrome'un _error alanı errorText olur ve gövde/hata sayısı sınırlanır.
 */
export function parseHar(
  rawJson: string,
  options: NoiseFilterOptions = {},
  limits: HarLimits = {},
): HarParseResult {
  const maxErrors = limits.maxErrors ?? 100;
  const maxBodyChars = limits.maxBodyChars ?? 50_000;
  const maxSuccessfulRequests = limits.maxSuccessfulRequests ?? 0;

  let parsed: { log?: HarLog };
  try {
    parsed = JSON.parse(rawJson) as typeof parsed;
  } catch {
    throw new Error('HAR dosyası yarım ya da bozuk.');
  }

  const entries = parsed?.log?.entries;
  if (!Array.isArray(entries)) {
    throw new Error('HAR dosyasında istek kaydı yok.');
  }

  const toStatus = (n: unknown): number => {
    const num = typeof n === 'string' && /^\d{1,3}$/.test(n.trim()) ? Number(n) : n;
    return typeof num === 'number' && Number.isInteger(num) && num >= 0 && num <= 599 ? num : 0;
  };
  const cap = (text: string | undefined) => (text === undefined ? undefined : truncateText(text, maxBodyChars));

  const valid = entries
    .map((entry, idx) => ({ entry, idx }))
    .filter(
      ({ entry }) =>
        entry && typeof entry === 'object' && typeof entry.request?.url === 'string' && entry.request.url.length > 0,
    );
  const skippedEntries = entries.length - valid.length;

  const normalized: NetworkError[] = valid.map(({ entry, idx }) => {
    const reqHeaders = headerListToMap(entry.request?.headers);
    const resHeaders = headerListToMap(entry.response?.headers);
    const item: NetworkError = {
      id: `har-${idx + 1}`,
      timestamp: entry.startedDateTime ?? new Date(0).toISOString(),
      method: (entry.request?.method ?? 'GET').toUpperCase(),
      url: entry.request?.url ?? '',
      status: toStatus(entry.response?.status),
    };
    if (typeof entry.time === 'number' && entry.time >= 0) item.durationMs = Math.round(entry.time);
    if (reqHeaders) item.requestHeaders = reqHeaders;

    const postData = entry.request?.postData;
    const reqBody =
      postData?.text ||
      (postData?.params && postData.params.length > 0
        ? postData.params.map((p) => `${encodeURIComponent(p.name ?? '')}=${encodeURIComponent(p.value ?? '')}`).join('&')
        : undefined);
    const cappedReq = cap(reqBody);
    if (cappedReq) item.requestBody = cappedReq;

    if (resHeaders) item.responseHeaders = resHeaders;
    const rawRes = decodeHarContent(entry.response?.content);
    const hasRawGraphQlError =
      item.status >= 200 && item.status < 400 && hasGraphQlErrors(rawRes);
    const cappedRes = cap(rawRes);
    if (cappedRes) item.responseBody = cappedRes;

    if (item.status === 0) {
      const errorText = entry.response?._error ?? entry._error ?? entry._failureText ?? entry.response?.statusText;
      if (errorText) item.errorText = errorText;
    } else if (hasRawGraphQlError && !hasGraphQlErrors(cappedRes)) {
      // Kırpma sonrası JSON bozulsa bile 200 OK GraphQL hatası gürültü filtresinden kaçmasın
      item.errorText = 'GraphQL errors';
    }
    return item;
  });

  const errorOptions = maxSuccessfulRequests > 0 ? { ...options, keepSuccessfulRequests: false } : options;
  const { kept, filteredCount } = filterNetworkRequests(normalized, errorOptions);
  const networkRequests = collectHarNetworkRequests(normalized, options, maxSuccessfulRequests);
  const truncatedErrors = Math.max(0, kept.length - maxErrors);
  const errors = truncatedErrors > 0 ? kept.slice(kept.length - maxErrors) : kept;
  const sourceEnvironment = harSourceEnvironment(parsed.log ?? {}, valid.map(({ entry }) => entry), networkRequests.length === 0);
  const requestTimings = collectHarRequestTimings(normalized, options);
  return { errors, networkRequests, sourceEnvironment, filteredCount: filteredCount - networkRequests.length, truncatedErrors, skippedEntries, requestTimings };
}

/** Süresi olan, gürültü sayılmayan isteklerin son MAX_REQUEST_TIMINGS kadarı (statik dosya/izleme hariç). */
function collectHarRequestTimings(entries: NetworkError[], options: NoiseFilterOptions): RequestTiming[] {
  const filter = { ...options, keepSuccessfulRequests: true };
  const timings: RequestTiming[] = [];
  for (const entry of entries) {
    if (entry.durationMs === undefined) continue;
    if (isNoisyNetworkRequest({ url: entry.url, status: entry.status }, filter)) continue;
    const url = networkRequestAddress(entry.url);
    if (!url) continue;
    timings.push({ id: entry.id, method: entry.method, url, status: entry.status, durationMs: entry.durationMs, timestamp: entry.timestamp });
  }
  return timings.slice(-MAX_REQUEST_TIMINGS);
}

function collectHarNetworkRequests(
  entries: NetworkError[],
  options: NoiseFilterOptions,
  limit: number,
): NetworkRequest[] {
  const requests: NetworkRequest[] = [];
  const filter = { ...options, keepSuccessfulRequests: true };
  for (let index = entries.length - 1; index >= 0 && requests.length < limit; index--) {
    const entry = entries[index]!;
    if (entry.status < 200 || entry.status >= 400 || isNetworkFailure(entry)) continue;
    if (isNoisyNetworkRequest({ url: entry.url, status: entry.status }, filter)) continue;
    const parsed = NetworkRequestSchema.safeParse({
      id: entry.id,
      timestamp: entry.timestamp,
      method: entry.method,
      url: networkRequestAddress(entry.url),
      status: entry.status,
      durationMs: entry.durationMs,
      responsePreview: harResponsePreview(entry.responseBody),
    });
    if (parsed.success) requests.push(parsed.data);
  }
  return requests.reverse();
}

function harResponsePreview(body?: string): string | undefined {
  if (!body || body.length > MAX_NETWORK_RESPONSE_PREVIEW_CHARS) return undefined;
  try {
    const parsed: unknown = JSON.parse(body);
    // Yapısal maskeleme için bütünüyle okunabilen JSON nesneleri ve dizileri tutulur.
    return parsed && typeof parsed === 'object' ? body : undefined;
  } catch {
    return undefined;
  }
}

interface HarLog {
  entries?: HarEntry[];
  browser?: { name?: unknown; version?: unknown };
  pages?: Array<{ title?: unknown }>;
}

const HTTP_URL_RE = /^https?:\/\/\S+$/i;
/** Dosyadan gelen kısa metin: denetim karakteri yok, uzunluk sınırlı (ortam satırına girer). */
const cleanShort = (v: unknown, max = 60): string | undefined => {
  if (typeof v !== 'string') return undefined;
  const t = v.replace(/[\u0000-\u001f\u007f]/g, '').trim();
  return t.length > 0 ? t.slice(0, max) : undefined;
};

/**
 * HAR'ı kaydeden ortam: tarayıcı ve işletim sistemi istek başlıklarındaki `User-Agent` ile `sec-ch-ua*`
 * istemci ipuçlarından (Chromium), yoksa `log.browser`dan (Firefox); adres sayfa başlığından (Chrome başlığa
 * adresi yazar), yoksa ilk isteğin adresinden. Uydurma yok: bulunamayan alan boş kalır.
 */
function harSourceEnvironment(log: HarLog, entries: HarEntry[], allowRequestUrlFallback: boolean): HarSourceEnvironment {
  const header = (name: string): string | undefined => {
    for (const entry of entries) {
      const hit = entry.request?.headers?.find(
        (h) => typeof h?.name === 'string' && h.name.toLowerCase() === name && typeof h.value === 'string',
      );
      if (hit) return hit.value;
    }
    return undefined;
  };
  const unquote = (v: string | undefined) => v?.trim().replace(/^"(.*)"$/, '$1');
  const brands = [...(header('sec-ch-ua') ?? '').matchAll(/"([^"]+)"\s*;\s*v="([^"]+)"/g)].map((m) => ({
    brand: m[1]!,
    version: m[2]!,
  }));
  const env = describeBrowserEnvironment({
    userAgent: header('user-agent') ?? '',
    ...(brands.length > 0 ? { brands } : {}),
    platform: unquote(header('sec-ch-ua-platform')),
    platformVersion: unquote(header('sec-ch-ua-platform-version')),
  });

  const out: HarSourceEnvironment = {};
  const browserName = cleanShort(log.browser?.name);
  const browserMajor = /^(\d+)/.exec(cleanShort(log.browser?.version) ?? '')?.[1];
  const browser = env.browser ?? (browserName ? [browserName, browserMajor].filter(Boolean).join(' ') : undefined);
  if (browser) out.browser = browser;
  if (env.os) out.os = env.os;

  const pageTitle = cleanShort(log.pages?.[0]?.title, 2000);
  // Tek tek seçilebilen bir isteğin adresi, seçimden bağımsız paylaşılan ortam satırına taşınmaz.
  const firstUrl = allowRequestUrlFallback ? entries[0]?.request?.url : undefined;
  const url = pageTitle && HTTP_URL_RE.test(pageTitle) ? pageTitle : firstUrl && HTTP_URL_RE.test(firstUrl) ? firstUrl : undefined;
  if (url) out.url = url;
  return out;
}

/**
 * Logcat satırı: threadtime ("12-03 14:18:03.450  1024  1055 E Tag: msg"), brief ("E/Tag( 1234): msg"),
 * tag ("E/Tag: msg") ve bunların karışık biçimleri. Yıl ve Studio'nun PID-TID öneki de tanınır.
 * Boşlukla ayrılmış "E Tag:" biçimi yalnızca zaman damgası
 * veya PID/TID varsa tanınır; aksi halde "I think: ..." gibi sıradan cümleler seviye sanılırdı.
 */
const LOGCAT_LINE_RE =
  /^(?:((?:\d{4}-)?\d{2}-\d{2})\s+(\d{2}:\d{2}:\d{2})(?:\.(\d{1,6}))?\s+)?(?:(\d+)(?:\s+|-)\d+(?:\/\S+)?\s+)?([VDIWEFA])(\/|\s+)([^\s:(]+)(?:\(\s*\d+\))?\s*:\s?(.*)$/;
const STUDIO_LOGCAT_LINE_RE =
  /^(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2}:\d{2})(?:\.(\d{1,6}))?\s+\d+-\d+\s+(\S+)\s+(?:(?![VDIWEFA]\s)\S+\s+)?([VDIWEFA])\s+(.*)$/;
const ERROR_LEVELS = new Set(['E', 'F', 'A']);
/**
 * W (uyarı) satırları çoğunlukla gürültüdür ("Skipped 31 frames"); yalnızca hata belirtisi taşıyanlar
 * hatanın ön belirtisi olarak "warn" düzeyinde yakalanır.
 */
const WARN_SIGNAL_RE =
  /\b(?:\w*(?:error|exception)|fail(?:ed|ure|s)?|timed?[\s-]?out|timeout|denied|refused|unable|cannot|can't|couldn't|crash(?:ed)?|ANR|unreachable|unknown\s?host|not\s+found|invalid|rejected)\b/i;
/** Seviyesi bilinmeyen (ön eksiz) satırlar için çökme/hata göstergeleri. */
const UNPREFIXED_ERROR_RE =
  /(?:FATAL EXCEPTION|^[\w.$]+(?:Exception|Error)\b|\b(?:Exception|Error):|SIGABRT|SIGSEGV|EXC_BAD_ACCESS|Exception Type:|CrashReport|Terminating app due to uncaught exception)/i;
const STACK_LINE_RE = /^(?:at\s+|Caused by:|\.\.\.\s+\d+\s+more|#\d+\s+0x|\d+\s+\S+\s+0x[0-9a-fA-F]+)/i;
const EXCEPTION_SUMMARY_RE = /^[\w.$]+(?:Exception|Error)(?::|\s|$)/;
const IOS_HEADER_RE = /^(?:Exception Codes|Termination Reason|Triggered by Thread|Crashed Thread):/i;

interface ParsedLogLine {
  timestamp?: string;
  level?: string;
  tag?: string;
  text: string;
}

function parseLogLine(rawLine: string): ParsedLogLine {
  const studio = STUDIO_LOGCAT_LINE_RE.exec(rawLine);
  if (studio) {
    const [, date, hms, ms, tag, level, text] = studio;
    return { timestamp: logcatTimestamp(date!, hms!, ms), tag: tag!, level: level!, text: text! };
  }
  const m = LOGCAT_LINE_RE.exec(rawLine);
  if (m) {
    const [, date, hms, ms, pid, level, sep, tag, text] = m;
    const hasContext = Boolean(date) || Boolean(pid);
    if (sep === '/' || hasContext) {
      const timestamp = date && hms ? logcatTimestamp(date, hms, ms) : undefined;
      return { ...(timestamp ? { timestamp } : {}), level: level!, tag: tag!, text: text ?? '' };
    }
  }
  return { text: rawLine };
}

function logcatTimestamp(date: string, hms: string, fraction?: string): string {
  const separator = date.length === 10 ? 'T' : ' ';
  const millis = fraction ? `.${fraction.padEnd(3, '0').slice(0, 3)}` : '';
  return `${date}${separator}${hms}${millis}`;
}

/**
 * Android Logcat (threadtime/brief) veya iOS crash raporundan yalnızca hata/crash bloklarını ve stack
 * trace'lerini ayıklar. Seviye biliniyorsa E/F/A hata, hata belirtisi taşıyan W satırı uyarı sayılır
 * (I/D/V satırında "Error:" geçse de değil);
 * seviye bilinmiyorsa (ham metin, iOS) metin göstergeleri kullanılır. Stack satırlarındaki ön ek soyulur.
 */
export function parseLogcat(raw: string): { errors: ConsoleError[]; filteredLines: number } {
  const errors: ConsoleError[] = [];
  let filteredLines = 0;

  let current: ConsoleError | null = null;
  let stackBuffer: string[] = [];
  let currentTag: string | undefined;
  let currentFatal = false;
  let currentHasSummary = false;

  const flush = () => {
    if (!current) return;
    if (stackBuffer.length > 0) current.stack = stackBuffer.join('\n');
    errors.push(current);
    current = null;
    stackBuffer = [];
    currentTag = undefined;
    currentFatal = false;
    currentHasSummary = false;
  };

  for (const rawLine of raw.split(/\r?\n/)) {
    if (!rawLine.trim()) {
      // Boş satır: stack toplanmışsa blok biter (iOS thread blokları arasında)
      if (current && stackBuffer.length > 0) flush();
      continue;
    }

    const parsed = parseLogLine(rawLine);
    const text = parsed.text.trim();
    const isErrorLevel = parsed.level !== undefined && ERROR_LEVELS.has(parsed.level);
    const levelAllowsContinuation = parsed.level === undefined || isErrorLevel;

    if (current && levelAllowsContinuation && STACK_LINE_RE.test(text)) {
      stackBuffer.push(text);
      continue;
    }

    // FATAL EXCEPTION grubu: aynı etiketli sonraki E satırları aynı hataya aittir
    if (current && currentFatal && isErrorLevel && parsed.tag === currentTag) {
      if (!currentHasSummary && EXCEPTION_SUMMARY_RE.test(text)) {
        current.message = `${current.message} | ${text}`;
        currentHasSummary = true;
      }
      continue;
    }

    // iOS crash başlığı bağlamı ve çöken thread başlığı
    if (current && parsed.level === undefined) {
      if (IOS_HEADER_RE.test(text)) {
        current.message = `${current.message} | ${text}`;
        continue;
      }
      if (/^Thread \d+ Crashed:?$/i.test(text)) {
        stackBuffer.push(text);
        continue;
      }
      if (/^Thread \d+(?: name:.*)?:?$/i.test(text) && stackBuffer.length === 0) {
        continue; // çökmeyen thread başlığı: bloğu bozmadan atla
      }
    }

    const isWarnSignal = parsed.level === 'W' && WARN_SIGNAL_RE.test(text);
    const isError = parsed.level !== undefined ? isErrorLevel || isWarnSignal : UNPREFIXED_ERROR_RE.test(text);
    if (isError) {
      flush();
      current = {
        id: `log-${errors.length + 1}`,
        timestamp: parsed.timestamp ?? '00:00:00',
        level: isWarnSignal ? 'warn' : 'error',
        message: parsed.tag ? `${parsed.tag}: ${text}` : text,
        source: 'device-log',
      };
      currentTag = parsed.tag;
      currentFatal = /FATAL EXCEPTION/.test(text);
      currentHasSummary = false;
    } else {
      flush();
      filteredLines++;
    }
  }
  flush();

  return { errors, filteredLines };
}
