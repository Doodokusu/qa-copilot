import { describe, expect, it, vi } from 'vitest';
import type { EvidenceBundle, JiraProjectProfile } from '@qa-copilot/core';
import {
  FindingReportSchema,
  JiraRestClient,
  buildJiraSubmissionPayload,
  describeJiraFieldErrors,
  pickDefaultIssueType,
  resolveJiraFields,
  validateResolvedFields,
  type FindingReport,
  type JiraCreateMetaSnapshot,
  type JiraFetchLike,
} from '../index.js';

/**
 * Pilot bulgusu: sabit örnek proje + Jira'da olmayan profil alanları -> HTTP 400 ve okunmaz hata.
 * Bu testler proje/kayıt tipinin Jira'dan gelmesini, şemada olmayan alanın gönderilmemesini,
 * zorunluluğu yalnızca Jira'nın belirlemesini ve 400'ün alan bazlı açıklanmasını kilitler.
 */
const DC_BASE = 'https://jira.example.test';
const CLOUD_BASE = 'https://acme.atlassian.net';
const PAT = ['synthetic', 'pat', '001'].join('-');
const EMAIL = ['qa', 'tester'].join('.') + '@' + ['example', 'test'].join('.');

const jsonRes = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

function bundle(): EvidenceBundle {
  return {
    id: 'bundle-1',
    createdAt: '2026-12-04T10:00:00.000Z',
    channel: 'web',
    environment: { platform: 'web', browser: 'Chrome 131', os: 'macOS 15', appVersion: '3.2.0' },
    steps: [{ id: 's1', timestamp: '10:00:01', action: 'click', label: 'Kaydet' }],
    networkErrors: [],
    consoleErrors: [],
    files: [],
    noiseFilteredCount: 0,
  };
}

function draft(): FindingReport {
  return FindingReportSchema.parse({
    title: 'Kaydet butonu 500 döndü',
    severity: 'high',
    suspectedLayer: 'backend',
    triageReasoning: 'POST 500.',
    environmentSummary: 'Chrome 131',
    preconditions: [],
    stepsToReproduce: ['Kaydet’e bas.'],
    expectedResult: 'Kayıt oluşmalı.',
    actualResult: '500 döndü.',
    missingInformation: [],
    evidenceRefs: [],
    redactionsApplied: 0,
  });
}

/** Jira'da karşılığı olmayan alanlar taşıyan ekip profili (eski örnek profilin birebir sorunu) */
const profileWithUnknownFields: JiraProjectProfile = {
  projectKey: 'QA',
  displayName: 'QA',
  defaultIssueType: 'Bug',
  fieldCatalog: [
    {
      id: 'customfield_10301',
      label: 'Test Ortamı',
      type: 'select',
      required: true,
      visibility: 'always',
      order: 10,
      defaultValue: 'Test',
      options: [{ value: 'Test' }],
    },
  ],
  conditionalRules: [],
  findingTypeRules: [],
};

function liveMeta(fields: JiraCreateMetaSnapshot['fields']): JiraCreateMetaSnapshot {
  return {
    fetchedAt: '2026-12-04T10:00:00.000Z',
    apiFlavor: 'dc-9x',
    projectKey: 'QA',
    issueTypeId: '1',
    issueTypeName: 'Bug',
    fields,
  };
}

describe('proje ve kayıt tipi Jira’dan gelir', () => {
  it('Data Center: /project listesini anahtara göre sıralı döner', async () => {
    const fetchImpl = vi.fn<JiraFetchLike>(async () =>
      jsonRes([
        { key: 'WEB', name: 'Web' },
        { key: 'API', name: 'Servisler' },
        { name: 'anahtarsız' },
      ]),
    );
    const client = new JiraRestClient({ target: 'data-center', baseUrl: DC_BASE, pat: PAT, fetchImpl });
    expect(await client.listProjects()).toEqual([
      { key: 'API', name: 'Servisler' },
      { key: 'WEB', name: 'Web' },
    ]);
    expect(String(fetchImpl.mock.calls[0]![0])).toBe(`${DC_BASE}/rest/api/2/project`);
  });

  it('Data Center: 1.000’den fazla proje varsa TKP2371 gibi sondaki projeler sıralama öncesi kesilmez', async () => {
    const many = Array.from({ length: 1200 }, (_, i) => ({
      key: `PRJ${String(i).padStart(4, '0')}`,
      name: `Proje ${i}`,
    }));
    many.push({ key: 'TKP2371', name: 'TCI - Inflight Entertainment' });
    const fetchImpl = vi.fn<JiraFetchLike>(async () => jsonRes(many));
    const client = new JiraRestClient({ target: 'data-center', baseUrl: DC_BASE, pat: PAT, fetchImpl });
    const list = await client.listProjects();
    expect(list).toContainEqual({ key: 'TKP2371', name: 'TCI - Inflight Entertainment' });
    expect(list).toHaveLength(1201);
  });

  it('Cloud: 1.000’i aşan projeleri okumaya devam eder ve query araması destekler', async () => {
    const fetchImpl = vi.fn<JiraFetchLike>(async (url) => {
      const u = String(url);
      if (u.includes('query=TKP2371')) {
        return jsonRes({ values: [{ key: 'TKP2371', name: 'TCI - Inflight Entertainment' }], isLast: true });
      }
      const startAt = Number(/startAt=(\d+)/.exec(u)?.[1] ?? '0');
      const batch = Array.from({ length: 50 }, (_, idx) => {
        const n = startAt + idx;
        return n === 1049
          ? { key: 'TKP2371', name: 'TCI - Inflight Entertainment' }
          : { key: `C${String(n).padStart(4, '0')}`, name: `Cloud ${n}` };
      });
      return jsonRes({ values: batch, isLast: startAt + 50 >= 1050 });
    });
    const client = new JiraRestClient({ target: 'cloud', baseUrl: CLOUD_BASE, pat: PAT, email: EMAIL, fetchImpl });
    const all = await client.listProjects();
    expect(all.some((p) => p.key === 'TKP2371')).toBe(true);
    const searched = await client.listProjects('TKP2371');
    expect(searched).toEqual([{ key: 'TKP2371', name: 'TCI - Inflight Entertainment' }]);
  });

  it('tüm Jira REST çağrıları tarayıcı çerezlerini karıştırmamak için credentials: "omit" ve X-Atlassian-Token kullanır', async () => {
    const fetchImpl = vi.fn<JiraFetchLike>(async (url) => {
      if (String(url).endsWith('/myself')) return jsonRes({ displayName: 'QA', name: 'qa' });
      return jsonRes([]);
    });
    const client = new JiraRestClient({ target: 'data-center', baseUrl: DC_BASE, pat: PAT, fetchImpl });
    await client.verifyConnection();
    await client.listProjects();
    for (const [, init] of fetchImpl.mock.calls) {
      expect(init?.credentials).toBe('omit');
      const headers = init?.headers as Record<string, string>;
      expect(headers['X-Atlassian-Token']).toBe('no-check');
    }
  });

  it('Cloud: /project/search sayfalarını isLast gelene kadar okur', async () => {
    const fetchImpl = vi
      .fn<JiraFetchLike>()
      .mockResolvedValueOnce(jsonRes({ values: [{ key: 'A', name: 'a' }], isLast: false }))
      .mockResolvedValueOnce(jsonRes({ values: [{ key: 'B', name: 'b' }], isLast: true }));
    const client = new JiraRestClient({ target: 'cloud', baseUrl: CLOUD_BASE, pat: PAT, email: EMAIL, fetchImpl });
    expect((await client.listProjects()).map((p) => p.key)).toEqual(['A', 'B']);
    expect(String(fetchImpl.mock.calls[1]![0])).toContain('/rest/api/3/project/search?startAt=1');
  });

  it('proje listesi alınamazsa durum koduyla açık hata verir', async () => {
    const fetchImpl = vi.fn<JiraFetchLike>(async () => jsonRes({}, 403));
    const client = new JiraRestClient({ target: 'data-center', baseUrl: DC_BASE, pat: PAT, fetchImpl });
    await expect(client.listProjects()).rejects.toThrow('HTTP 403');
  });

  it('kayıt tiplerini createmeta’dan okur; DC 8.x’te proje kaydına düşer', async () => {
    const modern = vi.fn<JiraFetchLike>(async () =>
      jsonRes({ values: [{ id: '10', name: 'Hata' }, { id: '11', name: 'Alt Görev', subtask: true }] }),
    );
    const dc = new JiraRestClient({ target: 'data-center', baseUrl: DC_BASE, pat: PAT, fetchImpl: modern });
    expect(await dc.listIssueTypes('QA')).toEqual([
      { id: '10', name: 'Hata', subtask: false },
      { id: '11', name: 'Alt Görev', subtask: true },
    ]);

    const legacy = vi
      .fn<JiraFetchLike>()
      .mockResolvedValueOnce(jsonRes({}, 404))
      .mockResolvedValueOnce(jsonRes({ issueTypes: [{ id: '1', name: 'Bug' }] }));
    const old = new JiraRestClient({ target: 'data-center', baseUrl: DC_BASE, pat: PAT, fetchImpl: legacy });
    expect((await old.listIssueTypes('QA')).map((t) => t.name)).toEqual(['Bug']);
    expect(String(legacy.mock.calls[1]![0])).toBe(`${DC_BASE}/rest/api/2/project/QA`);
  });

  it('Cloud’da proje yoksa anlaşılır mesaj verir', async () => {
    const fetchImpl = vi.fn<JiraFetchLike>(async () => jsonRes({}, 404));
    const client = new JiraRestClient({ target: 'cloud', baseUrl: CLOUD_BASE, pat: PAT, email: EMAIL, fetchImpl });
    await expect(client.listIssueTypes('YOK')).rejects.toThrow('"YOK" projesi bulunamadı');
  });

  it('varsayılan kayıt tipi: tercih -> Bug/Hata/Defect -> ilk alt görev olmayan', () => {
    const types = [
      { id: '1', name: 'Alt Görev', subtask: true },
      { id: '2', name: 'Görev', subtask: false },
      { id: '3', name: 'Hata', subtask: false },
    ];
    expect(pickDefaultIssueType(types)?.name).toBe('Hata');
    expect(pickDefaultIssueType(types, 'görev')?.name).toBe('Görev');
    expect(pickDefaultIssueType(types, 'Olmayan')?.name).toBe('Hata');
    expect(pickDefaultIssueType([types[0]!, types[1]!])?.name).toBe('Görev');
    expect(pickDefaultIssueType([types[0]!])).toBeUndefined();
  });
});

describe('gönderim yalnızca Jira’nın tanıdığı alanları içerir', () => {
  it('canlı şema varken profilde olup şemada olmayan alan gönderilmez', () => {
    const resolved = resolveJiraFields({
      draft: draft(),
      bundle: bundle(),
      projectProfile: profileWithUnknownFields,
      createMeta: liveMeta([
        { id: 'priority', label: 'Öncelik', type: 'select', required: false, visibility: 'optional', order: 1, options: [{ value: 'High' }] },
      ]),
      currentValues: { priority: 'High' },
      touchedFieldIds: new Set(['priority']),
    });
    const payload = buildJiraSubmissionPayload({ target: 'data-center', projectKey: 'QA', draft: draft(), resolved });
    expect(payload.issueBody.fields).not.toHaveProperty('customfield_10301');
    expect(payload.issueBody.fields).toHaveProperty('priority');
  });

  it('canlı şema yoksa ekip profilindeki alanlar gönderilir (ekip kendi alan kimliklerini verir)', () => {
    const resolved = resolveJiraFields({ draft: draft(), bundle: bundle(), projectProfile: profileWithUnknownFields });
    const payload = buildJiraSubmissionPayload({ target: 'data-center', projectKey: 'QA', draft: draft(), resolved });
    expect(payload.issueBody.fields).toHaveProperty('customfield_10301');
  });

  it('profil olmadan yalnızca temel alanlar gider', () => {
    const resolved = resolveJiraFields({ draft: draft(), bundle: bundle() });
    const payload = buildJiraSubmissionPayload({ target: 'data-center', projectKey: 'QA', draft: draft(), resolved });
    expect(Object.keys(payload.issueBody.fields).sort()).toEqual(['description', 'issuetype', 'project', 'summary']);
  });

  it('yalnızca Jira’nın zorunlu tuttuğu, varsayılanı olmayan boş alan gönderimi durdurur', () => {
    const resolved = resolveJiraFields({
      draft: draft(),
      bundle: bundle(),
      projectProfile: profileWithUnknownFields,
      createMeta: liveMeta([
        { id: 'customfield_1', label: 'Ekip', type: 'text', required: true, visibility: 'always', order: 1 },
        { id: 'customfield_2', label: 'Varsayılanlı', type: 'text', required: true, hasDefaultValue: true, visibility: 'always', order: 2 },
      ]),
    });
    expect(resolved.visibleRequiredFields.map((f) => f.id)).toEqual(['customfield_1', 'customfield_2']);
    const errors = validateResolvedFields(resolved);
    expect(errors).toEqual([{ fieldId: 'customfield_1', label: 'Ekip', message: 'Jira bu alanı zorunlu tutuyor.' }]);
  });
});

describe('Jira 400 yanıtı okunur', () => {
  it('describeJiraFieldErrors alan adını ve Jira mesajını birlikte yazar', () => {
    expect(
      describeJiraFieldErrors({ customfield_10301: 'Field cannot be set.' }, { customfield_10301: 'Test Ortamı' }),
    ).toBe('Jira kaydı kabul etmedi. Test Ortamı (customfield_10301): Field cannot be set.');
  });

  it('yalnızca alan hatası dönen 400 "HTTP 400" diye değil, Jira’nın açıklamasıyla döner', async () => {
    const fetchImpl = vi.fn<JiraFetchLike>(async () =>
      jsonRes({ errorMessages: [], errors: { customfield_10301: 'Field cannot be set.' } }, 400),
    );
    const client = new JiraRestClient({ target: 'data-center', baseUrl: DC_BASE, pat: PAT, fetchImpl });
    const resolved = resolveJiraFields({ draft: draft(), bundle: bundle() });
    const payload = buildJiraSubmissionPayload({ target: 'data-center', projectKey: 'QA', draft: draft(), resolved });
    const res = await client.submitIssue(payload);
    expect(res.status).toBe('failed');
    expect(res.errorMessage).toBe('Jira kaydı kabul etmedi. customfield_10301: Field cannot be set.');
    expect(res.errorMessage).not.toContain('HTTP 400');
    expect(res.fieldErrors).toEqual({ customfield_10301: 'Field cannot be set.' });
  });
});
