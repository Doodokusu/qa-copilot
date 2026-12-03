import { describe, expect, it, vi } from 'vitest';
import type { JiraFetchLike } from '@qa-copilot/jira-kit';
import { createGatewayApp } from '../app.js';
import type { GatewayAuditEvent } from '../security.js';

describe('@qa-copilot/gateway — SSRF Koruması, Stateless PAT ve Metadata Audit', () => {
  it('SSRF saldırı girişimlerini (cloud metadata IP ve allowlist dışı host) 403 ile engeller', async () => {
    const app = createGatewayApp({
      allowedJiraOrigins: ['https://jira.kurum.internal'],
    });

    const ipRes = await app.request('/api/v1/jira/myself', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Jira-Pat': 'sample-pat' },
      body: JSON.stringify({ baseUrl: 'http://169.254.169.254', target: 'data-center' }),
    });
    expect(ipRes.status).toBe(403);

    const rogueRes = await app.request('/api/v1/jira/myself', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Jira-Pat': 'sample-pat' },
      body: JSON.stringify({ baseUrl: 'https://evil.example.com', target: 'data-center' }),
    });
    expect(rogueRes.status).toBe(403);
  });

  it('izinli kurumsal Jira adresine PAT yönlendirir ve audit günlüğüne PAT sızdırmaz', async () => {
    const audits: GatewayAuditEvent[] = [];
    const fetchMock = vi.fn<JiraFetchLike>(async () =>
      new Response(JSON.stringify({ displayName: 'Ömer Uçar', name: 'o.ucar' }), { status: 200 }),
    );

    const app = createGatewayApp({
      allowedJiraOrigins: ['https://jira.kurum.internal'],
      fetchImpl: fetchMock,
      onAudit: (ev) => audits.push(ev),
    });

    const secretPat = 'very-secret-pat-value-999';
    const res = await app.request('/api/v1/jira/myself', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Jira-Pat': secretPat },
      body: JSON.stringify({ baseUrl: 'https://jira.kurum.internal', target: 'data-center' }),
    });

    expect(res.status).toBe(200);
    const body = (await res.json()) as { displayName: string };
    expect(body.displayName).toBe('Ömer Uçar');

    // Audit kaydında PAT asla bulunmamalı!
    expect(audits).toHaveLength(1);
    expect(JSON.stringify(audits)).not.toContain(secretPat);
    expect(audits[0]?.targetOrigin).toBe('https://jira.kurum.internal');
  });
});
