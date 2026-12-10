import { describe, expect, it, vi } from 'vitest';
import type { EvidenceBundle, JiraProjectProfile } from '@qa-copilot/core';
import {
  FindingReportSchema,
  JiraIssueTypeNotFoundError,
  JiraRestClient,
  JiraSubmissionPayloadSchema,
  buildJiraSubmissionPayload,
  formatJiraCloudAdf,
  formatJiraCloudMarkdown,
  formatJiraWikiMarkup,
  parseCreateMetaDc9,
  parseCreateMetaLegacy8,
  resolveJiraFields,
  serializeJiraFieldValue,
  validateResolvedFields,
  type AdfDocument,
  type AdfNode,
  type FindingReport,
  type JiraFetchLike,
} from '../index.js';

const CLOUD_BASE = 'https://acme-qa.atlassian.net';
const DC_BASE = 'https://jira.kurum.internal';
const SYNTHETIC_EMAIL = ['qa', 'tester'].join('.') + '@' + ['example', 'test'].join('.');
const SYNTHETIC_TOKEN = ['synthetic', 'cloud', 'tok', '001'].join('-');
const SYNTHETIC_DC_PAT = ['synthetic', 'dc', 'pat', '001'].join('-');

const jsonRes = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

function sampleBundle(): EvidenceBundle {
  return {
    id: 'bundle-cloud-1',
    createdAt: '2026-12-03T19:00:00.000Z',
    channel: 'web',
    environment: {
      platform: 'web',
      browser: 'Chrome 131',
      os: 'macOS 15',
      appVersion: '3.2.0',
      url: 'https://shop.example.test/checkout',
    },
    steps: [
      { id: 's1', timestamp: '10:00:01', action: 'click', label: 'Ödeme butonuna tıklandı' },
    ],
    networkErrors: [],
    consoleErrors: [],
    files: [],
    noiseFilteredCount: 0,
  };
}

function sampleDraft(overrides: Partial<FindingReport> = {}): FindingReport {
  return FindingReportSchema.parse({
    title: '[WEB] Ödeme sayfasında HTTP 500 hatası',
    findingCategory: 'functional',
    severity: 'high',
    suspectedLayer: 'backend',
    triageReasoning: 'POST /api/pay 500 döndü (n1).',
    environmentSummary: 'Chrome 131 · macOS 15 · App 3.2.0',
    preconditions: ['Kullanıcı giriş yapmıştır.', 'Sepette 1 ürün vardır.'],
    stepsToReproduce: ['Sepete git.', 'Ödeme butonuna tıkla.'],
    expectedResult: 'Ödeme onay ekranı açılmalıdır.',
    actualResult: 'HTTP 500 hatası döndü ve ekran dondu.',
    technicalEvidenceJson: '{"status":500,"endpoint":"/api/pay"}',
    missingInformation: ['Farklı kart tipiyle denenmedi.'],
    evidenceRefs: ['n1'],
    redactionsApplied: 2,
    ...overrides,
  });
}

/** Jira Cloud ADF v1 doğrulayıcı: boş text düğümü veya boş kapsayıcı olmadığını özyinelemeli doğrular. */
function assertValidAdfTree(node: AdfDocument | AdfNode): void {
  if (node.type === 'text') {
    expect(typeof node.text).toBe('string');
    expect(node.text.length).toBeGreaterThan(0);
    return;
  }
  expect(Array.isArray(node.content)).toBe(true);
  expect(node.content.length).toBeGreaterThan(0);
  for (const child of node.content) {
    assertValidAdfTree(child);
  }
}

describe('Madde 5.4 — Jira Cloud Basic Auth ve e-posta zorunluluğu', () => {
  it('negatif: Cloud hedefinde email eksik, boş veya yalnız boşluk ise hata fırlatır (Bearer fallback yok)', () => {
    for (const email of [undefined, '', '   \t\n ']) {
      expect(
        () =>
          new JiraRestClient({
            target: 'cloud',
            baseUrl: CLOUD_BASE,
            pat: SYNTHETIC_TOKEN,
            ...(email !== undefined ? { email } : {}),
            fetchImpl: vi.fn<JiraFetchLike>(),
          }),
      ).toThrow('Jira Cloud bağlantısı için e-posta adresi zorunludur (Basic Auth).');
    }
  });

  it('pozitif: Cloud hedefinde email trimlenir ve Authorization: Basic <base64> başlığı gönderilir', async () => {
    const fetchMock = vi.fn<JiraFetchLike>(async (_url, init) => {
      const headers = init?.headers as Record<string, string>;
      expect(headers.Authorization).toBe(`Basic ${btoa(`${SYNTHETIC_EMAIL}:${SYNTHETIC_TOKEN}`)}`);
      expect(headers.Authorization?.startsWith('Bearer')).toBe(false);
      return jsonRes({ displayName: 'QA Testçi', accountId: 'acc-7788' });
    });

    const client = new JiraRestClient({
      target: 'cloud',
      baseUrl: `${CLOUD_BASE}/`,
      pat: SYNTHETIC_TOKEN,
      email: `  ${SYNTHETIC_EMAIL}  `,
      fetchImpl: fetchMock,
    });

    const identity = await client.verifyConnection();
    expect(identity).toEqual({ displayName: 'QA Testçi', username: 'acc-7788' });
    expect(String(fetchMock.mock.calls[0]?.[0])).toBe(`${CLOUD_BASE}/rest/api/3/myself`);
  });

  it('pozitif: Data Center hedefi email olmadan Bearer yetkilendirmesiyle çalışmaya devam eder', async () => {
    const fetchMock = vi.fn<JiraFetchLike>(async (_url, init) => {
      const headers = init?.headers as Record<string, string>;
      expect(headers.Authorization).toBe(`Bearer ${SYNTHETIC_DC_PAT}`);
      return jsonRes({ displayName: 'DC Kullanıcı', name: 'dc.user' });
    });

    const client = new JiraRestClient({
      target: 'data-center',
      baseUrl: DC_BASE,
      pat: SYNTHETIC_DC_PAT,
      fetchImpl: fetchMock,
    });

    const identity = await client.verifyConnection();
    expect(identity).toEqual({ displayName: 'DC Kullanıcı', username: 'dc.user' });
    expect(String(fetchMock.mock.calls[0]?.[0])).toBe(`${DC_BASE}/rest/api/2/myself`);
  });
});

describe('Madde 5.4 — Atlassian Document Format (ADF v1) üreticisi', () => {
  it('pozitif: tüm bölümleri geçerli ADF v1 yapısında ve boş text düğümü olmadan üretir', () => {
    const draft = sampleDraft();
    const adf = formatJiraCloudAdf(draft);

    expect(adf.version).toBe(1);
    expect(adf.type).toBe('doc');
    assertValidAdfTree(adf);

    const headings = adf.content.filter((n) => n.type === 'heading');
    expect(headings[0]).toMatchObject({
      type: 'heading',
      attrs: { level: 2 },
      content: [{ type: 'text', text: draft.title }],
    });

    const level3Texts = headings
      .filter((h) => h.attrs.level === 3)
      .map((h) => h.content[0]?.text);
    // Bağlam bilgisi (ortam, ön değerlendirme) en altta
    expect(level3Texts).toEqual([
      'Ön koşullar',
      'Tekrarlama adımları',
      'Beklenen sonuç',
      'Gerçekleşen sonuç',
      'Doğrulanması önerilen noktalar',
      'Teknik kanıt (kişisel veriler gizlendi)',
      'Ortam',
      'Ön değerlendirme',
    ]);

    const orderedList = adf.content.find((n) => n.type === 'orderedList');
    expect(orderedList?.type).toBe('orderedList');
    if (orderedList?.type === 'orderedList') {
      expect(orderedList.content).toHaveLength(2);
    }

    const codeBlock = adf.content.find((n) => n.type === 'codeBlock');
    expect(codeBlock).toEqual({
      type: 'codeBlock',
      attrs: { language: 'json' },
      content: [{ type: 'text', text: draft.technicalEvidenceJson }],
    });
  });

  it('pozitif: boş veya yalnızca boşluk içeren opsiyonel listeler/kanıtlar atlanır (sıfır boş text düğümü)', () => {
    const draft = sampleDraft({
      preconditions: ['', '   '],
      missingInformation: [''],
      technicalEvidenceJson: '   ',
    });
    const adf = formatJiraCloudAdf(draft);

    assertValidAdfTree(adf);
    expect(adf.content.some((n) => n.type === 'codeBlock')).toBe(false);
    const headingTexts = adf.content
      .filter((n) => n.type === 'heading')
      .map((h) => h.content[0]?.text);
    expect(headingTexts).not.toContain('Ön koşullar');
    expect(headingTexts).not.toContain('Doğrulanması önerilen noktalar');
    expect(headingTexts).not.toContain('Teknik kanıt (kişisel veriler gizlendi)');
  });

  it('pozitif: Wiki/Markdown/HTML özel karakterleri ADF düz metin düğümü olarak korunur', () => {
    const payloadText = '{code} !http://evil.test/x.png! [~admin] <script>alert(1)</script> ```json';
    const adf = formatJiraCloudAdf(
      sampleDraft({
        stepsToReproduce: [payloadText],
        actualResult: payloadText,
      }),
    );

    assertValidAdfTree(adf);
    const ordered = adf.content.find((n) => n.type === 'orderedList');
    expect(ordered?.type).toBe('orderedList');
    if (ordered?.type === 'orderedList') {
      expect(ordered.content[0]?.content[0]?.content[0]).toEqual({
        type: 'text',
        text: payloadText,
      });
    }
  });

  it('pozitif: buildJiraSubmissionPayload Cloud için ADF nesnesi, DC için Wiki Markup string üretir', () => {
    const draft = sampleDraft();
    const bundle = sampleBundle();
    const resolved = resolveJiraFields({ draft, bundle });

    const cloudPayload = buildJiraSubmissionPayload({
      target: 'cloud',
      projectKey: 'PAY',
      draft,
      resolved,
    });
    expect(cloudPayload.issueBody.fields.description).toEqual(formatJiraCloudAdf(draft));

    const dcPayload = buildJiraSubmissionPayload({
      target: 'data-center',
      projectKey: 'PAY',
      draft,
      resolved,
    });
    expect(dcPayload.issueBody.fields.description).toBe(formatJiraWikiMarkup(draft));

    // Pano kopyalama için Markdown formatlayıcı korunur
    expect(formatJiraCloudMarkdown(draft)).toContain('## [WEB] Ödeme sayfasında HTTP 500 hatası');
  });

  it('Cloud ortam ve çok satırlı alanları ADF, Data Center düz metin alır', () => {
    const draft = sampleDraft();
    const createMeta = parseCreateMetaDc9('PAY', '1', 'Bug', [
      { fieldId: 'environment', name: 'Environment', schema: { type: 'string', system: 'environment' } },
      { fieldId: 'customfield_1', name: 'Notes', schema: { type: 'string', custom: 'jira:textarea' } },
      { fieldId: 'customfield_2', name: 'Version', schema: { type: 'string', custom: 'jira:textfield' } },
    ], { apiFlavor: 'cloud-v3' });
    const currentValues = { environment: 'Chrome\r\n\r\nmacOS', customfield_1: 'Adım 1\nAdım 2', customfield_2: 'v1.2' };
    const resolved = resolveJiraFields({ draft, bundle: sampleBundle(), createMeta, currentValues });
    const cloud = buildJiraSubmissionPayload({ target: 'cloud', projectKey: 'PAY', draft, resolved }).issueBody.fields;
    const dc = buildJiraSubmissionPayload({ target: 'data-center', projectKey: 'PAY', draft, resolved }).issueBody.fields;
    const paragraph = (text: string) => ({ type: 'paragraph', content: text ? [{ type: 'text', text }] : [] });

    expect(cloud.environment).toEqual({ type: 'doc', version: 1, content: ['Chrome', '', 'macOS'].map(paragraph) });
    expect(cloud.customfield_1).toEqual({ type: 'doc', version: 1, content: ['Adım 1', 'Adım 2'].map(paragraph) });
    expect(cloud.customfield_2).toBe('v1.2');
    expect(dc).toMatchObject(currentValues);
    expect(createMeta.fields.find((field) => field.id === 'environment')?.type).toBe('textarea');
  });

  it.each(['cloud', 'data-center'] as const)('%s serbest Jira metnini gönderimden önce maskeler', (target) => {
    const draft = sampleDraft();
    const createMeta = parseCreateMetaDc9('PAY', '1', 'Bug', [
      { fieldId: 'environment', name: 'Environment', schema: { type: 'string', system: 'environment' } },
      { fieldId: 'customfield_1', name: 'Contact', schema: { type: 'string', custom: 'jira:textfield' } },
      { fieldId: 'customfield_2', name: 'Link', schema: { type: 'string', custom: 'jira:url' } },
    ]);
    const currentValues = {
      environment: 'Chrome\nİç kod şirket-abc',
      customfield_1: 'Sipariş 12345678901, kişi tester@example.test',
      customfield_2: 'https://docs.test/search?q=tester%40example.test',
    };
    const resolved = resolveJiraFields({ draft, bundle: sampleBundle(), createMeta, currentValues });
    const { issueBody: { fields } } = buildJiraSubmissionPayload({
      target, projectKey: 'PAY', draft, resolved,
      redactionOptions: { customRules: [{ name: 'İç kod', pattern: 'şirket-abc', placeholderPrefix: 'INTERNAL' }] },
    });
    expect(fields.customfield_1).toBe('Sipariş 12345678901, kişi [REDACTED:EMAIL_1]');
    expect(fields.customfield_2).toBe(currentValues.customfield_2);
    expect(JSON.stringify(fields.environment)).toContain('[REDACTED:INTERNAL_1]');
    expect(JSON.stringify(fields.environment)).not.toContain('şirket-abc');
    expect(resolved.values).toMatchObject(currentValues);
  });
});

describe('Madde 5.4 — Jira Cloud REST API v3 uçtan uca akış (mock fetch)', () => {
  it('pozitif: Cloud v3 verifyConnection, sayfalamalı createmeta ve ADF + ek + link ile submit', async () => {
    const seenUrls: string[] = [];
    const fetchMock = vi.fn<JiraFetchLike>(async (url, init) => {
      const u = String(url);
      seenUrls.push(u);
      const headers = init?.headers as Record<string, string>;
      expect(headers.Authorization).toBe(`Basic ${btoa(`${SYNTHETIC_EMAIL}:${SYNTHETIC_TOKEN}`)}`);

      if (u === `${CLOUD_BASE}/rest/api/3/myself`) {
        return jsonRes({ displayName: 'Cloud QA', accountId: 'cloud-qa-id' });
      }
      if (u.includes('/rest/api/3/issue/createmeta/PAY/issuetypes?startAt=0&maxResults=50')) {
        return jsonRes({
          startAt: 0,
          maxResults: 50,
          total: 3,
          isLast: false,
          values: [
            { id: '10001', name: 'Story' },
            { id: '10002', name: 'Task' },
          ],
        });
      }
      if (u.includes('/rest/api/3/issue/createmeta/PAY/issuetypes?startAt=2&maxResults=50')) {
        return jsonRes({
          startAt: 2,
          maxResults: 50,
          total: 3,
          isLast: true,
          values: [{ id: '10004', name: 'Bug' }],
        });
      }
      if (u.includes('/rest/api/3/issue/createmeta/PAY/issuetypes/10004?startAt=0')) {
        return jsonRes({
          startAt: 0,
          maxResults: 100,
          total: 1,
          isLast: true,
          fields: [
            {
              fieldId: 'priority',
              name: 'Priority',
              required: true,
              hasDefaultValue: true,
              schema: { type: 'priority', system: 'priority' },
              allowedValues: [{ id: '2', name: 'High' }],
            },
          ],
        });
      }
      if (u === `${CLOUD_BASE}/rest/api/3/issue` && init?.method === 'POST') {
        const body = JSON.parse(String(init.body));
        expect(body.fields.description).toMatchObject({ version: 1, type: 'doc' });
        expect(body.fields.labels).toBeUndefined();
        return jsonRes({ key: 'PAY-301' }, 201);
      }
      if (u === `${CLOUD_BASE}/rest/api/3/issue/PAY-301?fields=attachment,issuelinks`) {
        return jsonRes({ fields: { attachment: [], issuelinks: [] } });
      }
      if (u === `${CLOUD_BASE}/rest/api/3/issue/PAY-301/attachments`) {
        expect(headers['X-Atlassian-Token']).toBe('no-check');
        return jsonRes([{ id: 'att-cloud-1' }], 200);
      }
      if (u === `${CLOUD_BASE}/rest/api/3/issueLink`) {
        return new Response('', { status: 201 });
      }
      throw new Error(`Beklenmeyen URL: ${u}`);
    });

    const client = new JiraRestClient({
      target: 'cloud',
      baseUrl: CLOUD_BASE,
      pat: SYNTHETIC_TOKEN,
      email: SYNTHETIC_EMAIL,
      fetchImpl: fetchMock,
    });

    const me = await client.verifyConnection();
    expect(me).toMatchObject({ displayName: 'Cloud QA', username: 'cloud-qa-id' });

    const meta = await client.fetchCreateMeta('PAY', 'bug');
    expect(meta.apiFlavor).toBe('cloud-v3');
    expect(meta.issueTypeId).toBe('10004');
    expect(meta.issueTypeName).toBe('Bug');
    expect(meta.availableIssueTypes).toEqual(['Story', 'Task', 'Bug']);
    expect(meta.fields[0]?.hasDefaultValue).toBe(true);

    const draft = sampleDraft();
    const resolved = resolveJiraFields({ draft, bundle: sampleBundle(), createMeta: meta });
    // priority zorunlu ama hasDefaultValue: true olduğu için boşken doğrulamadan geçmeli
    expect(validateResolvedFields(resolved)).toEqual([]);

    const payload = buildJiraSubmissionPayload({
      target: 'cloud',
      projectKey: 'PAY',
      draft,
      resolved,
      idempotencyKey: 'bundle-cloud-1',
      attachments: [
        {
          id: 'a1',
          filename: 'evidence.txt',
          mimeType: 'text/plain',
          base64Content: btoa('redacted evidence'),
          sizeBytes: 17,
        },
      ],
      issueLinks: [{ targetIssueKey: 'PAY-100', linkTypeName: 'Relates', direction: 'outward' }],
    });

    const result = await client.submitIssue(payload);
    expect(result.status).toBe('created');
    expect(result.issueKey).toBe('PAY-301');
    expect(result.issueUrl).toBe(`${CLOUD_BASE}/browse/PAY-301`);
    expect(result.attachmentResults).toEqual([{ filename: 'evidence.txt', ok: true }]);
    expect(result.linkResults).toEqual([
      { targetIssueKey: 'PAY-100', linkTypeName: 'Relates', ok: true },
    ]);

    // Cloud akışında tek bir /rest/api/2/ çağrısı bile olmamalı
    expect(seenUrls.some((u) => u.includes('/rest/api/2/'))).toBe(false);
  });

  it('Cloud bağlantı testi tanımlı hesap kimliği bulunmadan başarılı olmaz', async () => {
    const fetchMock = vi.fn<JiraFetchLike>(async () => jsonRes({ displayName: 'Cloud QA' }));
    const client = new JiraRestClient({
      target: 'cloud', baseUrl: CLOUD_BASE, pat: SYNTHETIC_TOKEN, email: SYNTHETIC_EMAIL, fetchImpl: fetchMock,
    });
    await expect(client.verifyConnection()).rejects.toThrow();
  });

  it('negatif: Cloud createmeta 404 aldığında DC 8.x fallback çağırmaz, hata fırlatır', async () => {
    const fetchMock = vi.fn<JiraFetchLike>(async () => new Response('Not Found', { status: 404 }));
    const client = new JiraRestClient({
      target: 'cloud',
      baseUrl: CLOUD_BASE,
      pat: SYNTHETIC_TOKEN,
      email: SYNTHETIC_EMAIL,
      fetchImpl: fetchMock,
    });

    await expect(client.fetchCreateMeta('PAY', 'Bug')).rejects.toThrow(/Jira alan listesi alınamadı: Jira bu adresi bulamadı \(HTTP 404\)/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

});

describe('Madde 5.3 — createmeta issuetype sayfalama ve sessiz fallback engeli', () => {
  it('negatif: DC 9.x / Cloud v3 akışında istenen kayıt tipi yoksa values[0] yerine JiraIssueTypeNotFoundError fırlatır', async () => {
    const fetchMock = vi.fn<JiraFetchLike>(async (url) => {
      const u = String(url);
      if (u.includes('startAt=0')) {
        return jsonRes({
          startAt: 0,
          maxResults: 50,
          total: 3,
          isLast: false,
          values: [
            { id: '1', name: 'Story' },
            { id: '2', name: 'Task' },
          ],
        });
      }
      return jsonRes({
        startAt: 2,
        maxResults: 50,
        total: 3,
        isLast: true,
        values: [{ id: '3', name: 'Epic' }],
      });
    });

    const client = new JiraRestClient({
      target: 'data-center',
      baseUrl: DC_BASE,
      pat: SYNTHETIC_DC_PAT,
      fetchImpl: fetchMock,
    });

    let caught: unknown;
    try {
      await client.fetchCreateMeta('PAY', 'Defect');
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(JiraIssueTypeNotFoundError);
    const err = caught as JiraIssueTypeNotFoundError;
    expect(err.projectKey).toBe('PAY');
    expect(err.requestedIssueType).toBe('Defect');
    expect(err.availableIssueTypes).toEqual(['Story', 'Task', 'Epic']);
    expect(err.message).toContain('"PAY" projesinde "Defect" kayıt tipi bulunamadı.');
    expect(err.message).toContain('Story, Task, Epic');
  });

  it('negatif: 8.x fallback (parseCreateMetaLegacy8) istenen kayıt tipini bulamazsa issuetypes[0] dönmez, JiraIssueTypeNotFoundError fırlatır', async () => {
    const legacyPayload = {
      projects: [
        {
          key: 'PAY',
          issuetypes: [
            { id: '10', name: 'Bug', fields: {} },
            { id: '11', name: 'Task', fields: {} },
          ],
        },
      ],
    };

    expect(() => parseCreateMetaLegacy8('PAY', 'Incident', legacyPayload)).toThrow(
      JiraIssueTypeNotFoundError,
    );

    const fetchMock = vi.fn<JiraFetchLike>(async (url) => {
      if (String(url).includes('/createmeta/PAY/issuetypes')) {
        return new Response('Not Found', { status: 404 });
      }
      return jsonRes(legacyPayload);
    });

    const client = new JiraRestClient({
      target: 'data-center',
      baseUrl: DC_BASE,
      pat: SYNTHETIC_DC_PAT,
      fetchImpl: fetchMock,
    });

    await expect(client.fetchCreateMeta('PAY', 'Incident')).rejects.toSatisfy((err: unknown) => {
      return (
        err instanceof JiraIssueTypeNotFoundError &&
        err.projectKey === 'PAY' &&
        err.requestedIssueType === 'Incident' &&
        err.availableIssueTypes.join(',') === 'Bug,Task'
      );
    });
  });

  it('pozitif: 8.x fallback eşleşen tipi bulduğunda availableIssueTypes listesini snapshot üzerinde döner', () => {
    const snap = parseCreateMetaLegacy8('PAY', 'bug', {
      projects: [
        {
          key: 'PAY',
          issuetypes: [
            { id: '10', name: 'Story', fields: {} },
            { id: '11', name: 'Bug', fields: {} },
          ],
        },
      ],
    });
    expect(snap.apiFlavor).toBe('dc-8x-fallback');
    expect(snap.issueTypeName).toBe('Bug');
    expect(snap.availableIssueTypes).toEqual(['Story', 'Bug']);
  });

  it('eksik kayıt tipi sayfalarını tamamlanmış liste olarak sunmaz', async () => {
    let id = 0;
    const fetchMock = vi.fn<JiraFetchLike>(async () =>
      jsonRes({ isLast: false, total: 9999, values: [{ id: String(++id), name: 'Story' }] }),
    );
    const client = new JiraRestClient({ target: 'data-center', baseUrl: DC_BASE, pat: SYNTHETIC_DC_PAT, fetchImpl: fetchMock });
    await expect(client.fetchCreateMeta('PAY', 'Bug')).rejects.toThrow('tamamı');
    expect(fetchMock).toHaveBeenCalledTimes(10);
  });

});

describe('Madde 5.3 — hasDefaultValue ve bilinmeyen şema tipleri (unsupported)', () => {
  it('pozitif/negatif: hasDefaultValue=true zorunlu alan boşken geçer; false/undefined iken hata verir ve merge sırasında korunur', () => {
    const createMeta = parseCreateMetaDc9('PAY', '10004', 'Bug', [
      {
        fieldId: 'customfield_default_ok',
        name: 'Varsayılanlı Alan',
        required: true,
        hasDefaultValue: true,
        schema: { type: 'string', custom: 'com.atlassian.jira.plugin.system.customfieldtypes:textfield' },
      },
      {
        fieldId: 'customfield_must_fill',
        name: 'Zorunlu Boş Alan',
        required: true,
        hasDefaultValue: false,
        schema: { type: 'string' },
      },
      {
        fieldId: 'customfield_date_default',
        name: 'Hedef Tarih',
        required: true,
        hasDefaultValue: true,
        schema: { type: 'date' },
      },
    ]);

    expect(createMeta.fields.find((f) => f.id === 'customfield_default_ok')?.hasDefaultValue).toBe(true);
    expect(createMeta.fields.find((f) => f.id === 'customfield_must_fill')?.hasDefaultValue).toBe(false);

    const profile: JiraProjectProfile = {
      projectKey: 'PAY',
      displayName: 'Ödeme',
      defaultIssueType: 'Bug',
      fieldCatalog: [
        {
          id: 'customfield_default_ok',
          label: 'Varsayılanlı Alan (Config)',
          type: 'text',
          required: true,
          visibility: 'always',
          order: 10,
        },
      ],
      conditionalRules: [],
      findingTypeRules: [],
    };

    const resolved = resolveJiraFields({
      draft: sampleDraft(),
      bundle: sampleBundle(),
      projectProfile: profile,
      createMeta,
    });

    // Merge sonrasında hasDefaultValue: true korunmuş olmalı
    expect(resolved.allFields.find((f) => f.id === 'customfield_default_ok')?.hasDefaultValue).toBe(
      true,
    );

    const errors = validateResolvedFields(resolved);
    expect(errors.map((e) => e.fieldId)).toEqual(['customfield_must_fill']);

    // hasDefaultValue=true olsa bile kullanıcı geçersiz tarih girdiyse biçim hatası yakalanır
    const withBadDate = resolveJiraFields({
      draft: sampleDraft(),
      bundle: sampleBundle(),
      createMeta,
      currentValues: {
        customfield_must_fill: 'Dolu',
        customfield_date_default: '03/12/2026',
      },
      touchedFieldIds: new Set(['customfield_must_fill', 'customfield_date_default']),
    });
    expect(validateResolvedFields(withBadDate).map((e) => e.fieldId)).toEqual([
      'customfield_date_default',
    ]);
  });

  it('pozitif/negatif: bilinmeyen şema tipleri unsupported olur; bilinen tipler ve allowedValues korunur', () => {
    const snap = parseCreateMetaDc9('PAY', '10004', 'Bug', [
      {
        fieldId: 'customfield_assets',
        name: 'Etkilenen Varlık',
        required: true,
        schema: {
          type: 'any',
          custom: 'com.riadalabs.jira.plugins.insight:rlabs-customfield-default-object',
        },
      },
      {
        fieldId: 'customfield_unknown_str',
        name: 'Özel Eklenti Alanı',
        required: false,
        schema: { type: 'string', custom: 'com.vendor.plugin:complex-widget' },
      },
      {
        fieldId: 'timetracking',
        name: 'Zaman Takibi',
        required: false,
        schema: { type: 'timetracking', system: 'timetracking' },
      },
      {
        fieldId: 'customfield_multi_user',
        name: 'İzleyiciler',
        required: false,
        schema: {
          type: 'array',
          items: 'user',
          custom: 'com.atlassian.jira.plugin.system.customfieldtypes:multiuserpicker',
        },
      },
      {
        fieldId: 'customfield_plain_str',
        name: 'Düz Metin',
        required: false,
        schema: { type: 'string' },
      },
      {
        fieldId: 'customfield_no_schema',
        name: 'Şemasız Metin',
        required: false,
      },
      {
        fieldId: 'customfield_allowed_only',
        name: 'Seçenekli Özel Tip',
        required: false,
        schema: { type: 'securitylevel', system: 'security' },
        allowedValues: [{ id: '10', name: 'İç Kullanım' }],
      },
      {
        fieldId: 'customfield_unsupported_default',
        name: 'Varsayılanlı Desteklenmeyen',
        required: true,
        hasDefaultValue: true,
        schema: {
          type: 'any',
          custom: 'com.riadalabs.jira.plugins.insight:rlabs-customfield-object',
        },
      },
      {
        fieldId: 'customfield_team',
        name: 'Ekip',
        required: false,
        schema: { type: 'team', custom: 'com.atlassian.teams:rm-teams-custom-field-team' },
      },
    ]);

    const byId = new Map(snap.fields.map((f) => [f.id, f]));
    expect(byId.get('customfield_assets')?.type).toBe('unsupported');
    expect(byId.get('customfield_unknown_str')?.type).toBe('unsupported');
    expect(byId.get('timetracking')?.type).toBe('unsupported');
    expect(byId.get('customfield_multi_user')?.type).toBe('multi-user');
    expect(byId.get('customfield_team')?.type).toBe('team');
    expect(byId.get('customfield_unsupported_default')?.type).toBe('unsupported');

    // Negatif doğrulama: standart string, şemasız alan ve allowedValues taşıyan alanlar desteklenmeye devam eder
    expect(byId.get('customfield_plain_str')?.type).toBe('text');
    expect(byId.get('customfield_no_schema')?.type).toBe('text');
    expect(byId.get('customfield_allowed_only')?.type).toBe('select');

    const resolved = resolveJiraFields({
      draft: sampleDraft(),
      bundle: sampleBundle(),
      createMeta: snap,
      currentValues: {
        customfield_unknown_str: 'gonderilmemeli',
        customfield_plain_str: 'merhaba',
      },
      touchedFieldIds: new Set(['customfield_unknown_str', 'customfield_plain_str']),
    });

    // Yalnızca zorunlu + hasDefaultValue olmayan unsupported alan engellenmeli
    const errors = validateResolvedFields(resolved);
    expect(errors).toHaveLength(1);
    expect(errors[0]?.fieldId).toBe('customfield_assets');
    expect(errors[0]?.message).toContain('Etkilenen Varlık');
    expect(errors[0]?.message).toContain('rlabs-customfield-default-object');
    expect(errors[0]?.message).toContain('bu sürümde desteklenmiyor');

    // serializeJiraFieldValue unsupported için her zaman undefined döner
    expect(
      serializeJiraFieldValue(byId.get('customfield_unknown_str')!, 'deger', 'cloud'),
    ).toBeUndefined();

    // buildJiraSubmissionPayload unsupported alanları gönderim gövdesine yazmaz
    const payload = buildJiraSubmissionPayload({
      target: 'cloud',
      projectKey: 'PAY',
      draft: sampleDraft(),
      resolved,
    });
    expect('customfield_unknown_str' in payload.issueBody.fields).toBe(false);
    expect('customfield_unsupported_default' in payload.issueBody.fields).toBe(false);
    expect(payload.issueBody.fields.customfield_plain_str).toBe('merhaba');
  });
});

describe('Madde 5.4 — HTTP 400 labels fallback temizliği', () => {
  it('pozitif: labels 400 hatasında kullanıcı etiketleri dahil tüm labels alanı silinip retry edilir ve uyarı düşülür', async () => {
    const sentBodies: Array<Record<string, unknown>> = [];
    const fetchMock = vi.fn<JiraFetchLike>(async (url, init) => {
      const u = String(url);
      if (u.includes('/search')) return jsonRes({ issues: [] });
      if (u.endsWith('/rest/api/2/issue') && init?.method === 'POST') {
        const body = JSON.parse(String(init.body)) as { fields: Record<string, unknown> };
        sentBodies.push(body.fields);
        if ('labels' in body.fields) {
          return jsonRes({ errors: { labels: "Field 'labels' cannot be set." } }, 400);
        }
        return jsonRes({ key: 'PAY-901' }, 201);
      }
      return jsonRes({});
    });

    const client = new JiraRestClient({
      target: 'data-center',
      baseUrl: DC_BASE,
      pat: SYNTHETIC_DC_PAT,
      fetchImpl: fetchMock,
    });

    const payload = JiraSubmissionPayloadSchema.parse({
      target: 'data-center',
      projectKey: 'PAY',
      issueTypeName: 'Bug',
      idempotencyKey: 'lbl-test-1',
      issueBody: {
        fields: {
          project: { key: 'PAY' },
          issuetype: { name: 'Bug' },
          summary: 'Etiket testi',
          labels: ['mobil', 'regression'],
        },
      },
      attachments: [],
      issueLinks: [],
      redactionsApplied: 0,
    });

    const res = await client.submitIssue(payload);
    expect(res.status).toBe('created');
    expect(res.issueKey).toBe('PAY-901');
    expect(sentBodies).toHaveLength(2);
    expect(sentBodies[0]?.labels).toEqual(['mobil', 'regression']);
    expect('labels' in (sentBodies[1] ?? {})).toBe(false);
    // Orijinal payload bozulmamış olmalı
    expect(payload.issueBody.fields.labels).toEqual(['mobil', 'regression']);
    expect(res.warnings?.some((w) => w.includes('labels'))).toBe(true);
  });

  it('pozitif: idempotencyKey yokken kullanıcı labels alanı 400 verirse yine labels temizlenip tek sefer retry edilir', async () => {
    let attempts = 0;
    const fetchMock = vi.fn<JiraFetchLike>(async (url, init) => {
      if (String(url).endsWith('/rest/api/3/issue') && init?.method === 'POST') {
        attempts++;
        const body = JSON.parse(String(init.body)) as { fields: Record<string, unknown> };
        if ('labels' in body.fields) {
          return jsonRes({ errors: { labels: "Field 'labels' cannot be set." } }, 400);
        }
        return jsonRes({ key: 'PAY-902' }, 201);
      }
      return jsonRes({});
    });

    const client = new JiraRestClient({
      target: 'cloud',
      baseUrl: CLOUD_BASE,
      pat: SYNTHETIC_TOKEN,
      email: SYNTHETIC_EMAIL,
      fetchImpl: fetchMock,
    });

    const payload = JiraSubmissionPayloadSchema.parse({
      target: 'cloud',
      projectKey: 'PAY',
      issueTypeName: 'Bug',
      issueBody: {
        fields: {
          project: { key: 'PAY' },
          summary: 'Cloud labels fallback',
          labels: ['checkout'],
        },
      },
      attachments: [],
      issueLinks: [],
      redactionsApplied: 0,
    });

    const res = await client.submitIssue(payload);
    expect(res.status).toBe('created');
    expect(res.issueKey).toBe('PAY-902');
    expect(attempts).toBe(2);
    expect(res.warnings).toHaveLength(1);
  });

  it('negatif: retry sonrası da 400 dönülürse sonsuz döngüye girmez, en fazla 2 deneme yapar', async () => {
    let attempts = 0;
    const fetchMock = vi.fn<JiraFetchLike>(async (url, init) => {
      if (String(url).includes('/search')) return jsonRes({ issues: [] });
      if (String(url).endsWith('/rest/api/2/issue') && init?.method === 'POST') {
        attempts++;
        return jsonRes({ errors: { labels: 'Field cannot be set.' } }, 400);
      }
      return jsonRes({});
    });

    const client = new JiraRestClient({
      target: 'data-center',
      baseUrl: DC_BASE,
      pat: SYNTHETIC_DC_PAT,
      fetchImpl: fetchMock,
    });

    const payload = JiraSubmissionPayloadSchema.parse({
      target: 'data-center',
      projectKey: 'PAY',
      issueTypeName: 'Bug',
      idempotencyKey: 'loop-guard',
      issueBody: { fields: { project: { key: 'PAY' }, summary: 'x', labels: ['a'] } },
      attachments: [],
      issueLinks: [],
      redactionsApplied: 0,
    });

    const res = await client.submitIssue(payload);
    expect(res.status).toBe('failed');
    expect(attempts).toBe(2);
  });
});
