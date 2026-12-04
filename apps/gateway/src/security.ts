/**
 * Gateway SSRF & Metadata-Only Audit Güvenlik Katmanı.
 *
 * - Yalnızca JIRA_ALLOWED_ORIGINS listesindeki kurumsal hostlara istek atılır (liste boşsa hiçbirine).
 * - Cloud metadata IP'leri (169.254.169.254) ve ham IP literalleri engellenir.
 * - Denetim günlüğüne ASLA PAT, API key veya ham bug metni yazılmaz (yalnızca metadata).
 */

const IPV4_LITERAL_RE = /^\d{1,3}(?:\.\d{1,3}){3}$/;

export interface JiraUrlCheckOptions {
  /** Yalnızca geliştirme: http:// ve ham IP/loopback adreslerine izin verir. Üretimde AÇILMAZ. */
  allowInsecureHttp?: boolean;
}

export type JiraUrlCheckResult =
  | { ok: true; normalizedOrigin: string; normalizedBaseUrl: string }
  | { ok: false; reason: string };

function safeOrigin(raw: string): string | null {
  try {
    return new URL(raw).origin;
  } catch {
    return null;
  }
}

/**
 * Fail-closed: JIRA_ALLOWED_ORIGINS boşsa HİÇBİR adrese istek atılmaz.
 * WHATWG URL ondalık/hex IP'leri (2130706433, 0x7f.1) noktalı IPv4'e normalize ettiği için
 * ham IP kontrolü bu biçimleri de kapsar. Bilinen sınır: DNS rebinding (allowlist'teki host güvenilir sayılır).
 */
export function isAllowedJiraBaseUrl(
  rawUrl: string,
  allowedOrigins: readonly string[],
  options: JiraUrlCheckOptions = {},
): JiraUrlCheckResult {
  if (allowedOrigins.length === 0) {
    return { ok: false, reason: 'JIRA_ALLOWED_ORIGINS tanımlı değil; gateway hiçbir Jira adresine istek atmaz.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { ok: false, reason: 'Geçersiz Jira URL biçimi.' };
  }

  if (parsed.username || parsed.password) {
    return { ok: false, reason: 'Jira URL içinde kullanıcı bilgisi (user:pass@) olamaz.' };
  }
  if (parsed.search || parsed.hash) {
    return { ok: false, reason: 'Jira URL sorgu (?) veya parça (#) içeremez.' };
  }

  const insecure = options.allowInsecureHttp === true;
  if (parsed.protocol !== 'https:' && !(insecure && parsed.protocol === 'http:')) {
    return { ok: false, reason: 'Yalnızca HTTPS Jira adreslerine izin verilir.' };
  }
  if (!insecure && (parsed.hostname.startsWith('[') || IPV4_LITERAL_RE.test(parsed.hostname))) {
    return { ok: false, reason: 'Ham IP adreslerine (IPv4/IPv6) SSRF koruması gereği izin verilmez.' };
  }

  const allowed = allowedOrigins.map(safeOrigin).filter((o): o is string => o !== null);
  if (!allowed.includes(parsed.origin)) {
    return { ok: false, reason: `"${parsed.origin}" izinli Jira host listesinde (JIRA_ALLOWED_ORIGINS) değil.` };
  }

  const path = parsed.pathname.replace(/\/+$/, '');
  return { ok: true, normalizedOrigin: parsed.origin, normalizedBaseUrl: `${parsed.origin}${path}` };
}

export interface GatewayAuditEvent {
  timestamp: string;
  action:
    | 'jira.myself'
    | 'jira.projects'
    | 'jira.issuetypes'
    | 'jira.createmeta'
    | 'jira.submit'
    | 'jira.retry-artifacts';
  targetOrigin: string;
  projectKey?: string;
  issueKey?: string;
  status: 'ok' | 'partial' | 'error';
  durationMs: number;
}
