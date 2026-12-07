import { describe, expect, it, vi } from 'vitest';
import type { JiraFetchLike } from '@qa-copilot/jira-kit';
import { createGatewayApp } from '../app.js';
import type { GatewayAuditEvent } from '../security.js';

const PAT = ['synthetic', 'gw', 'pat'].join('-');
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const post = (app: ReturnType<typeof createGatewayApp>, path: string, body: Record<string, unknown>, pat: string | null = PAT) =>
  app.request(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(pat ? { 'X-Jira-Pat': pat } : {}) },
    body: JSON.stringify(body),
  });

describe('Gateway — proje ve kayıt tipi listesi', () => {
  it('projeleri Jira’dan sıralı döner; audit PAT içermez', async () => {
    const events: GatewayAuditEvent[] = [];
    const fetchImpl = vi.fn<JiraFetchLike>(async () => json([{ key: 'WEB', name: 'Web' }, { key: 'API', name: 'Api' }]));
    const app = createGatewayApp({ allowedJiraOrigins: ['https://jira.corp'], fetchImpl, onAudit: (e) => events.push(e) });

    const res = await post(app, '/api/v1/jira/projects', { baseUrl: 'https://jira.corp', target: 'data-center' });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([{ key: 'API', name: 'Api' }, { key: 'WEB', name: 'Web' }]);
    expect(String(fetchImpl.mock.calls[0]![0])).toBe('https://jira.corp/rest/api/2/project');
    expect(events.map((e) => [e.action, e.status])).toEqual([['jira.projects', 'ok']]);
    expect(JSON.stringify(events)).not.toContain(PAT);
  });

  it('kayıt tiplerini döner; proje anahtarı audit’e yazılır', async () => {
    const events: GatewayAuditEvent[] = [];
    const fetchImpl = vi.fn<JiraFetchLike>(async () => json({ values: [{ id: '1', name: 'Hata' }], isLast: true }));
    const app = createGatewayApp({ allowedJiraOrigins: ['https://jira.corp'], fetchImpl, onAudit: (e) => events.push(e) });

    const res = await post(app, '/api/v1/jira/issuetypes', { baseUrl: 'https://jira.corp', projectKey: 'QA' });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([{ id: '1', name: 'Hata', subtask: false }]);
    expect(events[0]).toMatchObject({ action: 'jira.issuetypes', projectKey: 'QA', status: 'ok' });
  });

  it('allowlist dışı adres 403, PAT yoksa 401, proje anahtarı yoksa 400; Jira’ya istek gitmez', async () => {
    const fetchImpl = vi.fn<JiraFetchLike>(async () => json([]));
    const app = createGatewayApp({ allowedJiraOrigins: ['https://jira.corp'], fetchImpl });
    expect((await post(app, '/api/v1/jira/projects', { baseUrl: 'https://evil.test' })).status).toBe(403);
    expect((await post(app, '/api/v1/jira/projects', { baseUrl: 'https://jira.corp' }, null)).status).toBe(401);
    expect((await post(app, '/api/v1/jira/issuetypes', { baseUrl: 'https://jira.corp' })).status).toBe(400);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('Jira hata verirse 502 ve açık mesaj döner', async () => {
    const fetchImpl = vi.fn<JiraFetchLike>(async () => json({}, 403));
    const app = createGatewayApp({ allowedJiraOrigins: ['https://jira.corp'], fetchImpl });
    const res = await post(app, '/api/v1/jira/projects', { baseUrl: 'https://jira.corp' });
    expect(res.status).toBe(502);
    expect(((await res.json()) as { error: string }).error).toContain('HTTP 403');
  });
});
