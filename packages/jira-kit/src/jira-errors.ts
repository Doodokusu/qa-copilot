import type { JiraTarget } from '@qa-copilot/core';

/** Testçinin ne yapacağını belirleyen Jira HTTP hata türü. */
export type JiraHttpFailureKind =
  | 'auth'
  | 'captcha'
  | 'forbidden'
  | 'not-found'
  | 'rate-limit'
  | 'server'
  | 'redirect'
  | 'unknown';

export interface JiraHttpFailureContext {
  target?: JiraTarget | undefined;
  /** Jira Data Center `X-Authentication-Denied-Reason` başlığı (art arda hatalı girişte `CAPTCHA_CHALLENGE`). */
  deniedReason?: string | null | undefined;
  /** 404'te genel "adresi ve proje anahtarını kontrol et" yerine çağrıya özel yönlendirme. */
  notFoundFix?: string | undefined;
}

/**
 * Durum kodunu (ve Data Center CAPTCHA başlığını) hata türüne çevirir. `redirect: 'manual'` ile tarayıcı
 * yönlendirmeyi 0 (opaqueredirect), Node 3xx olarak verir: ikisi de kurum girişinin (SSO) araya girdiğini gösterir.
 */
export function classifyJiraHttpFailure(status: number, deniedReason?: string | null): JiraHttpFailureKind {
  if ((status === 401 || status === 403) && /captcha/i.test(deniedReason ?? '')) return 'captcha';
  if (status === 401) return 'auth';
  if (status === 403) return 'forbidden';
  if (status === 404) return 'not-found';
  if (status === 429) return 'rate-limit';
  if (status >= 500) return 'server';
  if (status === 0 || (status >= 300 && status < 400)) return 'redirect';
  return 'unknown';
}

function reasonAndFix(kind: JiraHttpFailureKind, ctx: JiraHttpFailureContext): [reason: string, fix?: string] {
  switch (kind) {
    case 'auth':
      return ctx.target === 'cloud'
        ? ['e-posta adresi veya API anahtarı hatalı', 'E-posta adresini ve Atlassian API anahtarını kontrol et.']
        : ['erişim anahtarı geçersiz veya süresi dolmuş', 'Jira’da yeni bir kişisel erişim anahtarı oluşturup tekrar dene.'];
    case 'captcha':
      return ['Jira art arda hatalı girişten sonra doğrulama istiyor', 'Tarayıcıda Jira’ya bir kez giriş yapıp tekrar dene.'];
    case 'forbidden':
      return ['bu hesabın bu işlem için izni yok', 'Jira yöneticinden projeye erişim izni iste.'];
    case 'not-found':
      return ['Jira bu adresi bulamadı', ctx.notFoundFix ?? 'Jira adresini ve proje anahtarını kontrol et.'];
    case 'rate-limit':
      return ['Jira istek sınırına ulaşıldı', 'Bir dakika bekleyip tekrar dene.'];
    case 'server':
      return ['Jira sunucusu şu an yanıt vermiyor', 'Biraz sonra tekrar dene.'];
    case 'redirect':
      return ['Jira isteği başka bir adrese yönlendirdi', 'Jira adresini kontrol et; kurum girişi araya giriyorsa Jira yöneticine sor.'];
    case 'unknown':
      return ['Jira beklenmeyen bir yanıt verdi'];
  }
}

/**
 * "Ne oldu + ne yapmalı" biçiminde hata metni: `<eylem>: <neden> (HTTP <kod>). <yönlendirme>`.
 * HTTP kodu destek için kalır; yönlendirmede (kod 0) gösterilmez. Metin anahtar ya da e-posta içermez.
 */
export function describeJiraHttpFailure(action: string, status: number, ctx: JiraHttpFailureContext = {}): string {
  const kind = classifyJiraHttpFailure(status, ctx.deniedReason);
  const [reason, fix] = reasonAndFix(kind, ctx);
  const code = status > 0 ? ` (HTTP ${status})` : '';
  return `${action}: ${reason}${code}.${fix ? ` ${fix}` : ''}`;
}

export class JiraHttpError extends Error {
  readonly kind: JiraHttpFailureKind;

  constructor(action: string, readonly status: number, ctx: JiraHttpFailureContext = {}) {
    super(describeJiraHttpFailure(action, status, ctx));
    this.name = 'JiraHttpError';
    this.kind = classifyJiraHttpFailure(status, ctx.deniedReason);
  }
}
