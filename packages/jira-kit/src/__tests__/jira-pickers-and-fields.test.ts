import { describe, expect, it, vi } from 'vitest';
import {
  JiraRestClient,
  buildDraftFromBundle,
  parseCreateMetaDc9,
  resolveJiraFields,
  serializeJiraFieldValue,
  type JiraFetchLike,
} from '../index.js';
import { EvidenceBundleSchema, type EvidenceBundle } from '@qa-copilot/core';

const DC_BASE = 'https://jira.example.com';
const CLOUD_BASE = 'https://example.atlassian.net';
const jsonRes = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

function sampleBundle(): EvidenceBundle {
  return EvidenceBundleSchema.parse({
    id: 'bundle-picker-1',
    channel: 'web',
    createdAt: '2026-12-07T12:00:00Z',
    environment: {
      platform: 'web',
      url: 'https://app.example.com/orders',
      pageTitle: 'Siparişler',
    },
    steps: [],
    consoleErrors: [],
    networkErrors: [
      {
        id: 'ne-1',
        method: 'POST',
        url: 'https://api.example.com/v1/orders',
        status: 500,
        timestamp: '2026-12-07T12:00:00Z',
      },
    ],
    files: [],
    redactionsApplied: 0,
  });
}

describe('createmeta pagination, autoCompleteUrl, and new field types', () => {
  it('continues pagination when Jira DC caps batch size at 50 instead of 100', async () => {
    const firstBatch = Array.from({ length: 50 }, (_, idx) => ({
      fieldId: `customfield_${100 + idx}`,
      name: `Alan ${idx}`,
      required: false,
      schema: { type: 'string' },
    }));
    const secondBatch = [
      {
        fieldId: 'customfield_999',
        name: 'Sayfa 2 Alanı',
        required: true,
        schema: { type: 'string' },
      },
    ];

    const fetchMock = vi.fn<JiraFetchLike>(async (url) => {
      const u = String(url);
      if (u.includes('/issuetypes?') || u.endsWith('/issuetypes')) {
        return jsonRes({ values: [{ id: '1', name: 'Bug' }], isLast: true });
      }
      if (u.includes('/issuetypes/1') && u.includes('startAt=0')) {
        return jsonRes({ values: firstBatch, size: 50, start: 0, last: false });
      }
      if (u.includes('/issuetypes/1') && u.includes('startAt=50')) {
        return jsonRes({ values: secondBatch, size: 50, start: 50, last: true });
      }
      return jsonRes({ values: [] });
    });

    const client = new JiraRestClient({
      target: 'data-center',
      baseUrl: DC_BASE,
      pat: ['tok', 'dc'].join('-'),
      fetchImpl: fetchMock,
    });
    const snap = await client.fetchCreateMeta('PAY', 'Bug');
    expect(snap.fields.some((f) => f.id === 'customfield_999')).toBe(true);
    expect(fetchMock.mock.calls.some(([u]) => String(u).includes('startAt=50'))).toBe(true);
  });

  it('captures autoCompleteUrl, operations, team, issue-picker, and keeps unknown plugin fields unsupported', () => {
    const snap = parseCreateMetaDc9('PAY', '1', 'Bug', [
      {
        fieldId: 'customfield_team',
        name: 'Hedef Ekip',
        schema: { type: 'team', custom: 'com.atlassian.teams:rm-teams-custom-field-team' },
        operations: ['set'],
      },
      {
        fieldId: 'customfield_issue',
        name: 'İlgili Görev',
        schema: { type: 'string', custom: 'com.vendor:issue-picker' },
        autoCompleteUrl: '/rest/api/2/issue/picker?query=',
      },
      {
        fieldId: 'customfield_multi_issue',
        name: 'İlgili Kayıtlar',
        schema: { type: 'array', items: 'issue', custom: 'com.vendor:multi-issue-picker' },
      },
      {
        fieldId: 'customfield_custom_picker',
        name: 'Özel Seçici',
        schema: { type: 'string', custom: 'com.acme.plugin:custom-picker' },
        autoCompleteUrl: '/rest/acme/1.0/options?q=',
      },
      {
        fieldId: 'customfield_custom_arr_picker',
        name: 'Özel Çoklu Seçici',
        schema: { type: 'array', items: 'string', custom: 'com.acme.plugin:multi-picker' },
        autoCompleteUrl: '/rest/acme/1.0/multi?q=',
      },
    ]);

    const byId = new Map(snap.fields.map((f) => [f.id, f]));
    expect(byId.get('customfield_team')?.type).toBe('team');
    expect(byId.get('customfield_team')?.operations).toEqual(['set']);
    expect(byId.get('customfield_issue')?.type).toBe('issue-picker');
    expect(byId.get('customfield_issue')?.autoCompleteUrl).toBe('/rest/api/2/issue/picker?query=');
    expect(byId.get('customfield_multi_issue')?.type).toBe('multi-issue-picker');
    expect(byId.get('customfield_custom_picker')?.type).toBe('unsupported');
    expect(byId.get('customfield_custom_arr_picker')?.type).toBe('unsupported');
  });

  it('serializes team, issue-picker, multi-issue-picker, and multi-user payloads accurately', () => {
    const snap = parseCreateMetaDc9('PAY', '1', 'Bug', [
      {
        fieldId: 'cf_team_rm',
        name: 'Team RM',
        schema: { type: 'team', custom: 'com.atlassian.teams:rm-teams-custom-field-team' },
      },
      {
        fieldId: 'cf_team_tempo',
        name: 'Team Tempo',
        schema: { type: 'any', custom: 'com.tempoplugin.tempo-teams:team.customfield' },
      },
      {
        fieldId: 'cf_team_tempo_cloud',
        key: 'io.tempo.jira__team',
        schema: { type: 'any' },
      },
      {
        fieldId: 'cf_issue_link',
        name: 'Issue Link',
        schema: { type: 'issuelink' },
      },
      {
        fieldId: 'cf_issue_str',
        name: 'Issue Custom',
        schema: { type: 'string', custom: 'com.vendor:issue-picker' },
      },
      {
        fieldId: 'cf_multi_issue',
        name: 'Multi Issue',
        schema: { type: 'array', items: 'issue', custom: 'com.vendor:multi-issue-picker' },
      },
      {
        fieldId: 'cf_multi_user',
        name: 'Watchers',
        schema: {
          type: 'array',
          items: 'user',
          custom: 'com.atlassian.jira.plugin.system.customfieldtypes:multiuserpicker',
        },
      },
    ]);

    const byId = new Map(snap.fields.map((f) => [f.id, f]));
    expect(serializeJiraFieldValue(byId.get('cf_team_rm')!, '482', 'data-center')).toBe('482');
    expect(serializeJiraFieldValue(byId.get('cf_team_rm')!, 'uuid-1', 'cloud')).toBe('uuid-1');
    expect(serializeJiraFieldValue(byId.get('cf_team_tempo')!, '19', 'data-center')).toBe('19');
    expect(byId.get('cf_team_tempo_cloud')?.type).toBe('team');
    expect(serializeJiraFieldValue(byId.get('cf_team_tempo_cloud')!, '19', 'cloud')).toBe('19');
    expect(serializeJiraFieldValue(byId.get('cf_issue_link')!, 'PAY-12', 'data-center')).toEqual({ key: 'PAY-12' });
    expect(serializeJiraFieldValue(byId.get('cf_issue_str')!, 'PAY-12', 'data-center')).toBe('PAY-12');
    expect(serializeJiraFieldValue(byId.get('cf_multi_issue')!, ['PAY-1', 'PAY-2'], 'data-center')).toEqual([
      { key: 'PAY-1' },
      { key: 'PAY-2' },
    ]);
    expect(serializeJiraFieldValue(byId.get('cf_multi_user')!, ['ali', 'ayse'], 'data-center')).toEqual([
      { name: 'ali' },
      { name: 'ayse' },
    ]);
    expect(serializeJiraFieldValue(byId.get('cf_multi_user')!, ['acc-1'], 'cloud')).toEqual([
      { accountId: 'acc-1' },
    ]);
  });

  it('promotes learned required fields and pinned optional fields cleanly', () => {
    const bundle = sampleBundle();
    const draft = buildDraftFromBundle(bundle, {
      totalRedactions: 0,
      byCategory: {},
      findings: [],
    });
    const meta = parseCreateMetaDc9('PAY', '1', 'Bug', [
      { fieldId: 'customfield_learned', name: 'Öğrenilen', required: false, schema: { type: 'string' } },
      { fieldId: 'customfield_pinned', name: 'Sabitlenen', required: false, schema: { type: 'string' } },
      { fieldId: 'customfield_optional', name: 'Opsiyonel', required: false, schema: { type: 'string' } },
    ]);

    const resolved = resolveJiraFields({
      draft,
      bundle,
      createMeta: meta,
      promotedRequiredFieldIds: new Set(['customfield_learned']),
      pinnedFieldIds: new Set(['customfield_pinned']),
    });
    const byId = new Map(resolved.allFields.map((f) => [f.id, f]));
    expect(byId.get('customfield_learned')?.required).toBe(true);
    expect(byId.get('customfield_learned')?.visibility).toBe('always');
    expect(byId.get('customfield_pinned')?.required).toBe(false);
    expect(byId.get('customfield_pinned')?.visibility).toBe('always');
    expect(byId.get('customfield_optional')?.required).toBe(false);
    expect(byId.get('customfield_optional')?.visibility).toBe('optional');
  });
});

describe('JiraRestClient user, epic, issue, team, and autoComplete search', () => {
  it('searchUsers sends username= on DC and query= on Cloud, filters inactive users', async () => {
    const dcFetch = vi.fn<JiraFetchLike>(async () =>
      jsonRes([
        { name: 'omer.u', displayName: 'Ömer Uçar', active: true },
        { name: 'pasif', displayName: 'Pasif Kullanıcı', active: false },
      ]),
    );
    const dcClient = new JiraRestClient({
      target: 'data-center',
      baseUrl: DC_BASE,
      pat: ['tok', 'dc'].join('-'),
      fetchImpl: dcFetch,
    });
    const dcUsers = await dcClient.searchUsers({ query: 'omer', projectKey: 'PAY' });
    expect(String(dcFetch.mock.calls[0]?.[0])).toContain('/rest/api/2/user/assignable/search?');
    expect(String(dcFetch.mock.calls[0]?.[0])).toContain('username=omer');
    expect(String(dcFetch.mock.calls[0]?.[0])).toContain('project=PAY');
    expect(dcUsers).toEqual([{ value: 'omer.u', label: 'Ömer Uçar', sublabel: '@omer.u' }]);

    const cloudFetch = vi.fn<JiraFetchLike>(async () =>
      jsonRes([{ accountId: 'acc-99', displayName: 'Cloud Test', emailAddress: 'c@example.com' }]),
    );
    const cloudClient = new JiraRestClient({
      target: 'cloud',
      baseUrl: CLOUD_BASE,
      pat: ['tok', 'cloud'].join('-'),
      email: 'c@example.com',
      fetchImpl: cloudFetch,
    });
    const cloudUsers = await cloudClient.searchUsers({ query: 'cloud', mode: 'all' });
    expect(String(cloudFetch.mock.calls[0]?.[0])).toContain('/rest/api/3/user/search?');
    expect(String(cloudFetch.mock.calls[0]?.[0])).toContain('query=cloud');
    expect(cloudUsers).toEqual([{ value: 'acc-99', label: 'Cloud Test' }]);
  });

  it('searchEpics uses GreenHopper on DC and searches by issue type ID when needed', async () => {
    const ghFetch = vi.fn<JiraFetchLike>(async () =>
      jsonRes({
        epicLists: [
          {
            epicNames: [
              { key: 'PAY-10', name: 'Ödeme Akışı', done: false },
              { key: 'PAY-11', name: 'Kapalı Epic', done: true },
            ],
          },
        ],
      }),
    );
    const client = new JiraRestClient({
      target: 'data-center',
      baseUrl: DC_BASE,
      pat: ['tok', 'dc'].join('-'),
      fetchImpl: ghFetch,
    });
    const epics = await client.searchEpics({ query: 'ödeme', projectKey: 'PAY' });
    expect(String(ghFetch.mock.calls[0]?.[0])).toContain('/rest/greenhopper/1.0/epics?');
    expect(String(ghFetch.mock.calls[0]?.[0])).toContain('projectKey=PAY');
    expect(epics).toEqual([{ value: 'PAY-10', label: 'PAY-10 — Ödeme Akışı' }]);

    const fallbackFetch = vi.fn<JiraFetchLike>(async (url) => {
      const path = new URL(String(url)).pathname;
      if (path.includes('/greenhopper/')) return jsonRes({ epicLists: [] });
      if (path.endsWith('/issuetype')) return jsonRes([{ id: '41', name: 'Plan', untranslatedName: 'Epic' }]);
      return jsonRes({ issues: [{ key: 'CORE-5', fields: { summary: 'Platform planı' } }] });
    });
    const fallbackClient = new JiraRestClient({
      target: 'data-center',
      baseUrl: DC_BASE,
      pat: ['tok', 'dc'].join('-'),
      fetchImpl: fallbackFetch,
    });
    const fallbackEpics = await fallbackClient.searchEpics({
      query: 'platform',
      projectKey: 'PAY',
      includeAllProjects: true,
    });
    const search = new URL(String(fallbackFetch.mock.calls[2]?.[0]));
    expect(search.pathname).toBe('/rest/api/2/search');
    expect(search.searchParams.get('jql')).toContain('issuetype in (41)');
    expect(search.searchParams.get('jql')).not.toContain('project =');
    expect(fallbackEpics).toEqual([{ value: 'CORE-5', label: 'CORE-5 — Platform planı' }]);
  });

  it('normalizes issue options and keeps Atlassian and Tempo team catalogs separate', async () => {
    const fetchMock = vi.fn<JiraFetchLike>(async (url) => {
      const u = String(url);
      if (u.includes('/issue/picker')) {
        return jsonRes({
          sections: [{ issues: [{ key: 'PAY-88', summary: '<b>Sepet</b> hatası' }] }],
        });
      }
      if (u.includes('/rest/teams-api/1.0/team')) {
        return jsonRes(Array.from({ length: 101 }, (_, index) => ({ id: index + 1, title: 'Ekip ' + (index + 1) })));
      }
      if (u.includes('/rest/tempo-teams/2/team')) {
        return jsonRes([
          { id: 12, name: 'Çekirdek Ekip' },
          { id: 13, name: 'Mobil' },
        ]);
      }
      return jsonRes([]);
    });

    const client = new JiraRestClient({
      target: 'data-center',
      baseUrl: DC_BASE,
      pat: ['tok', 'dc'].join('-'),
      fetchImpl: fetchMock,
    });
    expect(await client.searchIssues({ query: 'sepet', projectKey: 'PAY' })).toEqual([
      { value: 'PAY-88', label: 'PAY-88 — Sepet hatası' },
    ]);
    expect(await client.searchTeams({ query: 'çekirdek', provider: 'tempo' })).toEqual([
      { value: '12', label: 'Çekirdek Ekip' },
    ]);
    expect(await client.searchTeams({ query: '101' })).toEqual([{ value: '101', label: 'Ekip 101' }]);
  });

  it('Cloud parent aramasında oluşturulacak tipin bir üst seviyesini kullanır', async () => {
    const mock = vi.fn<JiraFetchLike>(async (input) => {
      const request = new URL(String(input));
      if (request.pathname === '/rest/api/3/issuetype') {
        return jsonRes([
          { id: '11', name: 'Hata', hierarchyLevel: 0 },
          { id: '12', name: 'Plan', hierarchyLevel: 1 },
          { id: '13', name: 'Program', hierarchyLevel: 2 },
        ]);
      }
      expect(request.pathname).toBe('/rest/api/3/search/jql');
      expect(request.searchParams.get('jql')).toContain('issuetype in (12)');
      return jsonRes({ issues: [{ key: 'DEMO-24', fields: { summary: 'Plan' } }] });
    });
    const client = new JiraRestClient({
      target: 'cloud', baseUrl: CLOUD_BASE, email: 'qa@example.test', pat: 'fixture-key', fetchImpl: mock,
    });
    expect(await client.searchEpics({ query: 'Plan', childIssueTypeId: '11' })).toEqual([
      { value: 'DEMO-24', label: 'DEMO-24 — Plan' },
    ]);
    expect(mock).toHaveBeenCalledTimes(2);
  });

  it('autocomplete sorgusunu var olan parametrede günceller ve Jira context yolunu korur', async () => {
    const fetchMock = vi.fn<JiraFetchLike>(async () => jsonRes([{ value: 'option-1' }]));
    const client = new JiraRestClient({ target: 'data-center', baseUrl: DC_BASE + '/jira', pat: 'fixture-key', fetchImpl: fetchMock });
    await client.queryAutoCompleteUrl('/rest/demo/options?project=DEMO&query=null', 'stok');
    const request = new URL(String(fetchMock.mock.calls[0]?.[0]));
    expect(request.pathname).toBe('/jira/rest/demo/options');
    expect(request.searchParams.getAll('query')).toEqual(['stok']);
    expect(request.searchParams.get('project')).toBe('DEMO');
  });

  it('queryAutoCompleteUrl validates same-origin /rest/ URLs and rejects SSRF targets', async () => {
    const fetchMock = vi.fn<JiraFetchLike>(async () =>
      jsonRes([{ value: 'opt-1', label: 'Birinci Seçenek' }]),
    );
    const client = new JiraRestClient({
      target: 'data-center',
      baseUrl: `${DC_BASE}/jira`,
      pat: ['tok', 'dc'].join('-'),
      fetchImpl: fetchMock,
    });

    const okRes = await client.queryAutoCompleteUrl('/jira/rest/acme/1.0/picker?q=', 'bir');
    expect(String(fetchMock.mock.calls[0]?.[0])).toBe(`${DC_BASE}/jira/rest/acme/1.0/picker?q=bir`);
    expect(okRes).toEqual([{ value: 'opt-1', label: 'Birinci Seçenek' }]);

    await expect(client.queryAutoCompleteUrl('https://evil.com/rest/a', 'x')).rejects.toThrow(/güvenlik/);
    await expect(client.queryAutoCompleteUrl('//evil.com/rest/a', 'x')).rejects.toThrow();
    await expect(client.queryAutoCompleteUrl('/admin/secrets', 'x')).rejects.toThrow();
  });
});
