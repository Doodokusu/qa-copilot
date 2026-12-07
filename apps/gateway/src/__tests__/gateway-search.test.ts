import { describe, expect, it, vi } from 'vitest';
import type { JiraFetchLike } from '@qa-copilot/jira-kit';
import { createGatewayApp } from '../app.js';
import type { GatewayAuditEvent } from '../security.js';

const HEADERS = { 'Content-Type': 'application/json', 'X-Jira-Pat': 'sample-pat' };

describe('Gateway — Jira picker ve autocomplete arama uçları', () => {
  it('search-users, search-epics, search-issues, search-teams ve field-autocomplete proxy eder', async () => {
    const audits: GatewayAuditEvent[] = [];
    const fetchMock = vi.fn<JiraFetchLike>(async (u) => {
      const url = String(u);
      if (url.includes('/user/assignable/search')) {
        return new Response(JSON.stringify([{ name: 'ali', displayName: 'Ali Yılmaz' }]), { status: 200 });
      }
      if (url.includes('/rest/greenhopper/1.0/epics')) {
        return new Response(
          JSON.stringify({ epicLists: [{ epicNames: [{ key: 'PAY-10', name: 'Ödeme' }] }] }),
          { status: 200 },
        );
      }
      if (url.includes('/issue/picker')) {
        return new Response(
          JSON.stringify({ sections: [{ issues: [{ key: 'PAY-42', summaryText: 'Kayıt 42' }] }] }),
          { status: 200 },
        );
      }
      if (url.includes('/rest/teams-api/1.0/team')) {
        return new Response(JSON.stringify([{ id: '7', title: 'Ödeme Ekibi' }]), { status: 200 });
      }
      if (url.includes('/rest/acme/1.0/options')) {
        return new Response(JSON.stringify([{ value: 'opt-1', label: 'Birinci' }]), { status: 200 });
      }
      return new Response('[]', { status: 200 });
    });

    const app = createGatewayApp({
      allowedJiraOrigins: ['https://jira.corp'],
      fetchImpl: fetchMock,
      onAudit: (e) => audits.push(e),
    });

    const uRes = await app.request('/api/v1/jira/search-users', {
      method: 'POST',
      headers: HEADERS,
      body: JSON.stringify({ baseUrl: 'https://jira.corp', target: 'data-center', query: 'ali', projectKey: 'PAY' }),
    });
    expect(uRes.status).toBe(200);
    expect(await uRes.json()).toEqual([{ value: 'ali', label: 'Ali Yılmaz', sublabel: '@ali' }]);

    const eRes = await app.request('/api/v1/jira/search-epics', {
      method: 'POST',
      headers: HEADERS,
      body: JSON.stringify({ baseUrl: 'https://jira.corp', target: 'data-center', query: 'öde', projectKey: 'PAY' }),
    });
    expect(eRes.status).toBe(200);
    expect(await eRes.json()).toEqual([{ value: 'PAY-10', label: 'PAY-10 — Ödeme' }]);

    const iRes = await app.request('/api/v1/jira/search-issues', {
      method: 'POST',
      headers: HEADERS,
      body: JSON.stringify({ baseUrl: 'https://jira.corp', target: 'data-center', query: 'PAY', projectKey: 'PAY' }),
    });
    expect(iRes.status).toBe(200);
    expect(await iRes.json()).toEqual([{ value: 'PAY-42', label: 'PAY-42 — Kayıt 42' }]);

    const tRes = await app.request('/api/v1/jira/search-teams', {
      method: 'POST',
      headers: HEADERS,
      body: JSON.stringify({ baseUrl: 'https://jira.corp', target: 'data-center', query: 'ödeme' }),
    });
    expect(tRes.status).toBe(200);
    expect(await tRes.json()).toEqual([{ value: '7', label: 'Ödeme Ekibi' }]);

    const aRes = await app.request('/api/v1/jira/field-autocomplete', {
      method: 'POST',
      headers: HEADERS,
      body: JSON.stringify({
        baseUrl: 'https://jira.corp',
        target: 'data-center',
        autoCompleteUrl: '/rest/acme/1.0/options?q=',
        query: 'bir',
      }),
    });
    expect(aRes.status).toBe(200);
    expect(await aRes.json()).toEqual([{ value: 'opt-1', label: 'Birinci' }]);
    expect(audits.map((a) => a.action)).toEqual([
      'jira.search-users',
      'jira.search-epics',
      'jira.search-issues',
      'jira.search-teams',
      'jira.field-autocomplete',
    ]);
  });

  it('negatif: field-autocomplete aynı origin dışı SSRF URL adresini 400 ile reddeder', async () => {
    const fetchMock = vi.fn<JiraFetchLike>(async () => new Response('[]', { status: 200 }));
    const app = createGatewayApp({ allowedJiraOrigins: ['https://jira.corp'], fetchImpl: fetchMock });

    const res = await app.request('/api/v1/jira/field-autocomplete', {
      method: 'POST',
      headers: HEADERS,
      body: JSON.stringify({
        baseUrl: 'https://jira.corp',
        target: 'data-center',
        autoCompleteUrl: 'https://evil.corp/rest/internal',
        query: 'x',
      }),
    });
    expect(res.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('negatif: izin verilmeyen baseUrl için search-users 403 döner', async () => {
    const fetchMock = vi.fn<JiraFetchLike>(async () => new Response('[]', { status: 200 }));
    const app = createGatewayApp({ allowedJiraOrigins: ['https://jira.corp'], fetchImpl: fetchMock });

    const res = await app.request('/api/v1/jira/search-users', {
      method: 'POST',
      headers: HEADERS,
      body: JSON.stringify({ baseUrl: 'https://other.corp', target: 'data-center', query: 'a' }),
    });
    expect(res.status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
