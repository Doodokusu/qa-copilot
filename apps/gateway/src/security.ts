/**
 * Gateway SSRF & Metadata-Only Audit Güvenlik Katmanı.
 *
 * - Yalnızca JIRA_ALLOWED_ORIGINS listesindeki kurumsal hostlara istek atılır.
 * - Cloud metadata IP'leri (169.254.169.254) ve ham IP literalleri engellenir.
 * - Denetim günlüğüne ASLA PAT, API key veya ham bug metni yazılmaz (yalnızca metadata).
 */

const IPV4_LITERAL_RE = /^\d{1,3}(?:\.\d{1,3}){3}$/;

export function isAllowedJiraBaseUrl(
  rawUrl: string,
  allowedOrigins: readonly string[],
): { ok: true; normalizedOrigin: string } | { ok: false; reason: string } {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { ok: false, reason: 'Geçersiz Jira URL biçimi.' };
  }

  if (parsed.protocol !== 'https:' && parsed.hostname !== 'localhost' && parsed.hostname !== '127.0.0.1') {
    return { ok: false, reason: 'Üretim ortamında yalnızca HTTPS Jira adreslerine izin verilir.' };
  }

  if (IPV4_LITERAL_RE.test(parsed.hostname) && parsed.hostname !== '127.0.0.1') {
    return { ok: false, reason: 'Ham IP adreslerine SSRF koruması gereği izin verilmez.' };
  }

  if (allowedOrigins.length > 0 && !allowedOrigins.includes(parsed.origin)) {
    return { ok: false, reason: `"${parsed.origin}" izinli Jira host listesinde (JIRA_ALLOWED_ORIGINS) değil.` };
  }

  return { ok: true, normalizedOrigin: parsed.origin };
}

export interface GatewayAuditEvent {
  timestamp: string;
  action: 'jira.myself' | 'jira.createmeta' | 'jira.submit' | 'jira.retry-artifacts';
  targetOrigin: string;
  projectKey?: string;
  issueKey?: string;
  status: 'ok' | 'partial' | 'error';
  durationMs: number;
}
