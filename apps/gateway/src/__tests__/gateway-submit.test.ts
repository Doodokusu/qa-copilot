import { describe, expect, it, vi } from 'vitest';
import type { JiraFetchLike } from '@qa-copilot/jira-kit';
import { createGatewayApp } from '../app.js';
import type { GatewayAuditEvent } from '../security.js';

const payload = {
  target: 'data-center',
  projectKey: 'PAY',
  issueTypeName: 'Bug',
  idempotencyKey: 'bundle-1',
  issueBody: { fields: { summary: 'x', project: { key: 'PAY' } } },
  attachments: [],
  issueLinks: [],
  redactionsApplied: 0,
};
const submit = (app: ReturnType<typeof createGatewayApp>) =>
  app.request('/api/v1/jira/issues', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Jira-Pat': 'sample-pat' },
    body: JSON.stringify({ baseUrl: 'https://jira.corp', target: 'data-center', payload }),
  });

describe('Gateway — aktarımda belirsiz sonuç ve beklenmeyen hata', () => {
  it('bağlantı koptu ve kontrol edilemedi → 502 {status:"unknown"}, audit status=error, PAT sızmaz', async () => {
    const audits: GatewayAuditEvent[] = [];
    const fetchMock = vi.fn<JiraFetchLike>(async () => {
      throw new TypeError('fetch failed');
    });
    const app = createGatewayApp({ allowedJiraOrigins: ['https://jira.corp'], fetchImpl: fetchMock, onAudit: (e) => audits.push(e) });
    const res = await submit(app);
    expect(res.status).toBe(502);
    expect((await res.json()) as { status: string }).toMatchObject({ status: 'unknown' });
    expect(audits[0]?.status).toBe('error');
    expect(JSON.stringify(audits)).not.toContain('sample-pat');
  });

  it('pozitif: başarılı aktarım 200 döner ve idempotencyKey etiketi Jira’ya gider', async () => {
    const fetchMock = vi.fn<JiraFetchLike>(async (u, init) => {
      const url = String(u);
      if (url.includes('/search')) return new Response(JSON.stringify({ issues: [] }), { status: 200 });
      if (url.endsWith('/rest/api/2/issue') && init?.method === 'POST') return new Response(JSON.stringify({ key: 'PAY-1' }), { status: 201 });
      return new Response('{}', { status: 200 });
    });
    const res = await submit(createGatewayApp({ allowedJiraOrigins: ['https://jira.corp'], fetchImpl: fetchMock }));
    expect(res.status).toBe(200);
    const create = fetchMock.mock.calls.find(([u, i]) => String(u).endsWith('/rest/api/2/issue') && i?.method === 'POST')!;
    expect(String(create[1]!.body)).toContain('qacp-bundle-1');
  });

  it('beklenmeyen (senkron) istisna yakalanır: ham 500 değil, yapılandırılmış 502 unknown döner', async () => {
    const throwing = createGatewayApp({
      allowedJiraOrigins: ['https://jira.corp'],
      fetchImpl: (() => {
        throw new Error('boom');
      }) as unknown as JiraFetchLike,
    });
    const res = await submit(throwing);
    expect(res.status).toBe(502);
    expect((await res.json()) as { status: string }).toMatchObject({ status: 'unknown' });
  });

  it('Jira Cloud isteğinde e-posta yoksa 502 unknown yerine açık 400 döner', async () => {
    const fetchMock = vi.fn<JiraFetchLike>(async () => new Response('{}', { status: 200 }));
    const app = createGatewayApp({ allowedJiraOrigins: ['https://example.atlassian.net'], fetchImpl: fetchMock });
    const res = await app.request('/api/v1/jira/issues', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Jira-Pat': 'sample-pat' },
      body: JSON.stringify({
        baseUrl: 'https://example.atlassian.net',
        target: 'cloud',
        payload: { ...payload, target: 'cloud' },
      }),
    });
    expect(res.status).toBe(400);
    expect((await res.json()) as { error: string }).toMatchObject({
      error: expect.stringContaining('e-posta'),
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('createmeta: istenen kayıt tipi yoksa 422 ile availableIssueTypes listesini döner', async () => {
    const fetchMock = vi.fn<JiraFetchLike>(async () =>
      new Response(
        JSON.stringify({
          startAt: 0,
          maxResults: 50,
          total: 2,
          isLast: true,
          values: [
            { id: '1', name: 'Task' },
            { id: '2', name: 'Story' },
          ],
        }),
        { status: 200 },
      ),
    );
    const app = createGatewayApp({ allowedJiraOrigins: ['https://example.atlassian.net'], fetchImpl: fetchMock });
    const res = await app.request('/api/v1/jira/createmeta', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Jira-Pat': 'sample-pat' },
      body: JSON.stringify({
        baseUrl: 'https://example.atlassian.net',
        target: 'cloud',
        email: 'qa@example.test',
        projectKey: 'PAY',
        issueTypeName: 'Bug',
      }),
    });
    expect(res.status).toBe(422);
    expect((await res.json()) as { availableIssueTypes: string[]; error: string }).toMatchObject({
      availableIssueTypes: ['Task', 'Story'],
      error: expect.stringContaining('kayıt tipi bulunamadı'),
    });
  });
});
