import { describe, expect, it, vi } from 'vitest';
import {
  JiraHttpError,
  JiraRestClient,
  classifyJiraHttpFailure,
  describeJiraHttpFailure,
  type JiraFetchLike,
} from '../index.js';

/**
 * Regresyon: Jira hataları yalnızca "… alınamadı (HTTP 401)." diyordu; testçi anahtarın mı, iznin mi, adresin mi
 * yanlış olduğunu ayırt edemiyordu. Her hata ne olduğunu ve ne yapılacağını söyler; HTTP kodu destek için kalır.
 */
const DC_BASE = 'https://jira.example.test';
const CLOUD_BASE = 'https://acme.atlassian.net';
const PAT = ['synthetic', 'pat', '002'].join('-');
const EMAIL = ['qa', 'tester'].join('.') + '@' + ['example', 'test'].join('.');

const res = (status: number, headers: Record<string, string> = {}) =>
  new Response(status === 204 ? null : '{}', { status, headers: { 'Content-Type': 'application/json', ...headers } });

function dc(fetchImpl: JiraFetchLike) {
  return new JiraRestClient({ target: 'data-center', baseUrl: DC_BASE, pat: PAT, fetchImpl });
}

describe('Jira HTTP hata sınıflandırması', () => {
  it('durum kodu ve CAPTCHA başlığına göre türü ayırır', () => {
    expect(classifyJiraHttpFailure(401)).toBe('auth');
    expect(classifyJiraHttpFailure(403)).toBe('forbidden');
    expect(classifyJiraHttpFailure(403, 'CAPTCHA_CHALLENGE; login-url=https://jira.example.test/login.jsp')).toBe('captcha');
    expect(classifyJiraHttpFailure(401, 'CAPTCHA_CHALLENGE')).toBe('captcha');
    expect(classifyJiraHttpFailure(404)).toBe('not-found');
    expect(classifyJiraHttpFailure(429)).toBe('rate-limit');
    expect(classifyJiraHttpFailure(503)).toBe('server');
    expect(classifyJiraHttpFailure(0)).toBe('redirect');
    expect(classifyJiraHttpFailure(302)).toBe('redirect');
    expect(classifyJiraHttpFailure(418)).toBe('unknown');
  });

  it('negatif: CAPTCHA dışındaki reddetme nedeni yetki hatası olarak kalır', () => {
    expect(classifyJiraHttpFailure(403, 'AUTHENTICATED_FAILED')).toBe('forbidden');
    expect(classifyJiraHttpFailure(401, '')).toBe('auth');
  });

  it('her tür ne olduğunu ve ne yapılacağını söyler; Cloud ve Data Center anahtarı ayrı anlatılır', () => {
    expect(describeJiraHttpFailure('Jira proje listesi alınamadı', 401, { target: 'data-center' })).toBe(
      'Jira proje listesi alınamadı: erişim anahtarı geçersiz veya süresi dolmuş (HTTP 401). Jira’da yeni bir kişisel erişim anahtarı oluşturup tekrar dene.',
    );
    expect(describeJiraHttpFailure('Jira proje listesi alınamadı', 401, { target: 'cloud' })).toBe(
      'Jira proje listesi alınamadı: e-posta adresi veya API anahtarı hatalı (HTTP 401). E-posta adresini ve Atlassian API anahtarını kontrol et.',
    );
    expect(describeJiraHttpFailure('Jira proje listesi alınamadı', 403)).toContain('bu hesabın bu işlem için izni yok (HTTP 403). Jira yöneticinden');
    expect(describeJiraHttpFailure('Jira bağlantısı doğrulanamadı', 403, { deniedReason: 'CAPTCHA_CHALLENGE' })).toContain('Tarayıcıda Jira’ya bir kez giriş yapıp tekrar dene.');
    expect(describeJiraHttpFailure('Jira alan listesi alınamadı', 429)).toContain('istek sınırına ulaşıldı (HTTP 429). Bir dakika bekleyip tekrar dene.');
    expect(describeJiraHttpFailure('Jira alan listesi alınamadı', 503)).toContain('Jira sunucusu şu an yanıt vermiyor (HTTP 503). Biraz sonra tekrar dene.');
    expect(describeJiraHttpFailure('Jira bağlantısı doğrulanamadı', 0)).toBe(
      'Jira bağlantısı doğrulanamadı: Jira isteği başka bir adrese yönlendirdi. Jira adresini kontrol et; kurum girişi araya giriyorsa Jira yöneticine sor.',
    );
    expect(describeJiraHttpFailure('Jira bağlantısı doğrulanamadı', 404, { notFoundFix: 'Jira adresini kontrol et.' })).toBe(
      'Jira bağlantısı doğrulanamadı: Jira bu adresi bulamadı (HTTP 404). Jira adresini kontrol et.',
    );
    expect(describeJiraHttpFailure('Jira alan listesi alınamadı', 418)).toBe('Jira alan listesi alınamadı: Jira beklenmeyen bir yanıt verdi (HTTP 418).');
  });

  it('metinler üç nokta, İngilizce terim ve "createmeta" / "fallback" sızıntısı içermez', () => {
    for (const status of [0, 302, 401, 403, 404, 429, 500, 418]) {
      for (const target of ['cloud', 'data-center'] as const) {
        const text = describeJiraHttpFailure('Jira alan listesi alınamadı', status, { target });
        expect(text, `${status}/${target}`).not.toMatch(/\.\.\.|createmeta|fallback|token|endpoint|Unauthorized|Forbidden/i);
      }
    }
  });
});

describe('JiraRestClient: istemci hataları açıklamalı JiraHttpError olarak fırlar', () => {
  it('bağlantı testi: 401 anahtarı, 404 adresi işaret eder; anahtar mesajda geçmez', async () => {
    const unauthorized = await dc(vi.fn<JiraFetchLike>(async () => res(401))).verifyConnection().catch((e: unknown) => e);
    expect(unauthorized).toBeInstanceOf(JiraHttpError);
    expect((unauthorized as JiraHttpError).status).toBe(401);
    expect((unauthorized as JiraHttpError).kind).toBe('auth');
    expect((unauthorized as Error).message).toContain('Jira bağlantısı doğrulanamadı: erişim anahtarı geçersiz');
    expect((unauthorized as Error).message).not.toContain(PAT);

    const missing = await dc(vi.fn<JiraFetchLike>(async () => res(404))).verifyConnection().catch((e: unknown) => e);
    expect((missing as Error).message).toContain('Jira bu adresi bulamadı (HTTP 404). Ayarlar’daki Jira adresini kontrol et.');
  });

  it('Data Center CAPTCHA başlığı (403) ayrı yönlendirme verir', async () => {
    const fetchImpl = vi.fn<JiraFetchLike>(async () => res(403, { 'X-Authentication-Denied-Reason': 'CAPTCHA_CHALLENGE; login-url=https://jira.example.test/login.jsp' }));
    const err = await dc(fetchImpl).listProjects().catch((e: unknown) => e);
    expect((err as JiraHttpError).kind).toBe('captcha');
    expect((err as Error).message).toContain('Tarayıcıda Jira’ya bir kez giriş yapıp tekrar dene.');
  });

  it('Cloud 401 e-posta ve API anahtarını işaret eder', async () => {
    const client = new JiraRestClient({ target: 'cloud', baseUrl: CLOUD_BASE, pat: PAT, email: EMAIL, fetchImpl: vi.fn<JiraFetchLike>(async () => res(401)) });
    const err = await client.listProjects().catch((e: unknown) => e);
    expect((err as Error).message).toContain('e-posta adresi veya API anahtarı hatalı (HTTP 401)');
    expect((err as Error).message).not.toContain(EMAIL);
  });

  it('alan listesi (Cloud/DC) ve arama uçları da aynı açıklamayı kullanır', async () => {
    const forbidden = vi.fn<JiraFetchLike>(async () => res(403));
    const client = dc(forbidden);
    for (const call of [
      () => client.fetchCreateMeta('PAY', 'Bug'),
      () => client.listIssueTypes('PAY'),
      () => client.searchUsers({ query: 'ay', mode: 'all' }),
      () => client.searchIssues({ query: 'ödeme', projectKey: 'PAY' }),
    ]) {
      const err = await call().catch((e: unknown) => e);
      expect(err).toBeInstanceOf(JiraHttpError);
      expect((err as Error).message).toMatch(/: bu hesabın bu işlem için izni yok \(HTTP 403\)\. Jira yöneticinden/);
      expect((err as Error).message).not.toMatch(/Cloud v3|Data Center\)|createmeta|fallback/);
    }
  });
});
