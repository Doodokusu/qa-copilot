import { describe, expect, it, vi } from 'vitest';
import type { JiraFetchLike } from '@qa-copilot/jira-kit';
import { createGatewayApp } from '../app.js';
import { isAllowedJiraBaseUrl } from '../security.js';

const post = (app: ReturnType<typeof createGatewayApp>, baseUrl: string, extra: RequestInit = {}) =>
  app.request('/api/v1/jira/myself', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Jira-Pat': 'sample-pat' },
    body: JSON.stringify({ baseUrl, target: 'data-center' }),
    ...extra,
  });

const okFetch = () =>
  vi.fn<JiraFetchLike>(async () => new Response(JSON.stringify({ displayName: 'Test', name: 't' }), { status: 200 }));

describe('Gateway SSRF — allowlist zorunlu (fail-closed)', () => {
  it('negatif: allowlist boşken iç ağ, metadata, IPv6 ve nip.io adresleri reddedilir', async () => {
    const fetchMock = okFetch();
    const app = createGatewayApp({ allowedJiraOrigins: [], fetchImpl: fetchMock });
    for (const url of [
      'http://127.0.0.1:6379',
      'http://localhost:9200',
      'https://[::1]',
      'https://[::ffff:a9fe:a9fe]',
      'http://2130706433',
      'https://0x7f.1',
      'https://metadata.google.internal',
      'https://169.254.169.254.nip.io',
      'https://jira.kurum.internal',
    ]) {
      expect((await post(app, url)).status, url).toBe(403);
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('pozitif: allowlist’teki https origin kabul edilir; yol sonundaki / normalize edilir', () => {
    const r = isAllowedJiraBaseUrl('https://jira.corp/jira/', ['https://jira.corp']);
    expect(r).toEqual({ ok: true, normalizedOrigin: 'https://jira.corp', normalizedBaseUrl: 'https://jira.corp/jira' });
  });

  it('negatif: userinfo, query ve fragment içeren baseUrl reddedilir', () => {
    const allow = ['https://jira.corp'];
    for (const url of ['https://user:pw@jira.corp', 'https://jira.corp?x=1', 'https://jira.corp/#frag', 'https://jira.corp/a?x=']) {
      expect(isAllowedJiraBaseUrl(url, allow).ok, url).toBe(false);
    }
  });

  it('negatif: allowlist’te olsa bile http, ham IP ve IPv6 literal varsayılanda reddedilir', () => {
    expect(isAllowedJiraBaseUrl('http://jira.corp', ['http://jira.corp']).ok).toBe(false);
    expect(isAllowedJiraBaseUrl('https://10.0.0.5', ['https://10.0.0.5']).ok).toBe(false);
    expect(isAllowedJiraBaseUrl('https://[::1]', ['https://[::1]']).ok).toBe(false);
  });

  it('pozitif: allowInsecureHttp açıkken (yalnızca dev) allowlist’teki http origin kabul edilir', () => {
    const r = isAllowedJiraBaseUrl('http://localhost:8080', ['http://localhost:8080'], { allowInsecureHttp: true });
    expect(r.ok).toBe(true);
  });
});

describe('Gateway — upstream çağrı güvenliği, CORS ve gövde sınırı', () => {
  it('Jira çağrısı redirect:manual ve zaman aşımı sinyaliyle yapılır; normalize edilmiş URL kullanılır', async () => {
    const fetchMock = okFetch();
    const app = createGatewayApp({ allowedJiraOrigins: ['https://jira.corp'], fetchImpl: fetchMock });
    const res = await post(app, 'https://jira.corp/jira/');
    expect(res.status).toBe(200);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toBe('https://jira.corp/jira/rest/api/2/myself');
    expect(init?.redirect).toBe('manual');
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  it('CORS varsayılanı kapalı; corsOrigin verilirse yalnızca o origin döner', async () => {
    const closed = createGatewayApp({ allowedJiraOrigins: ['https://jira.corp'] });
    const r1 = await closed.request('/health', { headers: { Origin: 'https://evil.test' } });
    expect(r1.headers.get('access-control-allow-origin')).toBeNull();

    const open = createGatewayApp({ allowedJiraOrigins: ['https://jira.corp'], corsOrigin: 'http://localhost:4173' });
    const r2 = await open.request('/health', { headers: { Origin: 'http://localhost:4173' } });
    expect(r2.headers.get('access-control-allow-origin')).toBe('http://localhost:4173');
  });

  it('gövde sınırını aşan istek 413 ile reddedilir; sınır altı istek geçer', async () => {
    const app = createGatewayApp({ allowedJiraOrigins: ['https://jira.corp'], fetchImpl: okFetch(), bodyLimitBytes: 200 });
    const big = await post(app, 'https://jira.corp', {
      body: JSON.stringify({ baseUrl: 'https://jira.corp', target: 'data-center', pad: 'x'.repeat(500) }),
    });
    expect(big.status).toBe(413);
    expect((await post(app, 'https://jira.corp')).status).toBe(200);
  });
});
