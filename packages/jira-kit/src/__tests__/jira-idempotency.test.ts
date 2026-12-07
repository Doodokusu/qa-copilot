import { describe, expect, it, vi } from 'vitest';
import { JiraRestClient, JiraSubmissionPayloadSchema, type JiraFetchLike } from '../index.js';

const BASE = 'https://jira.example.test';
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

function payload(overrides: Record<string, unknown> = {}) {
  return JiraSubmissionPayloadSchema.parse({
    target: 'data-center',
    projectKey: 'PAY',
    issueTypeName: 'Bug',
    issueBody: { fields: { summary: 'x', project: { key: 'PAY' }, labels: ['mobil'] } },
    attachments: [],
    issueLinks: [],
    redactionsApplied: 0,
    idempotencyKey: 'bundle-1',
    ...overrides,
  });
}
const client = (fetchImpl: JiraFetchLike) =>
  new JiraRestClient({ target: 'data-center', baseUrl: BASE, pat: 'sample-pat', fetchImpl });

const isCreate = (u: string, init?: RequestInit) => u.endsWith('/rest/api/2/issue') && init?.method === 'POST';
const isSearch = (u: string) => u.includes('/rest/api/2/search');
const createCalls = (m: ReturnType<typeof vi.fn<JiraFetchLike>>) =>
  m.mock.calls.filter(([u, i]) => isCreate(String(u), i));

describe('Jira idempotentlik — sıfır sentetik etiket, doğrulanmış Jira kaydına aktarım', () => {
  it('pozitif: oluşturma gövdesine qacp-* sentetik etiketi eklenmez, kullanıcı etiketleri korunur', async () => {
    const f = vi.fn<JiraFetchLike>(async (u, init) => {
      if (isCreate(String(u), init)) return json({ key: 'PAY-1' }, 201);
      return json({});
    });
    const res = await client(f).submitIssue(payload());
    expect(res.status).toBe('created');
    const body = JSON.parse(String(createCalls(f)[0]![1]!.body));
    expect(body.fields.labels).toEqual(['mobil']);
    expect(f.mock.calls.some(([u]) => isSearch(String(u)))).toBe(false);
  });

  it.each([502, 504, 201])('doğrulanmış kayıt anahtarı yoksa işlem belirsiz kalır (HTTP %s)', async (status) => {
    const f = vi.fn<JiraFetchLike>(async () => json({}, status));
    const result = await client(f).submitIssue(payload({
      attachments: [{ id: 'a', filename: 'a.txt', mimeType: 'text/plain', base64Content: 'eA==', sizeBytes: 1 }],
    }));
    expect(result).toMatchObject({ status: 'unknown', attachmentResults: [], linkResults: [] });
    expect(result.issueKey).toBeUndefined();
    expect(createCalls(f)).toHaveLength(1);
    expect(f).toHaveBeenCalledTimes(1);
  });

  it('ağ kesintisinde yeni kayıt veya arama isteği atmaz', async () => {
    const f = vi.fn<JiraFetchLike>(async () => { throw new TypeError('fetch failed'); });
    expect(await client(f).submitIssue(payload())).toMatchObject({ status: 'unknown' });
    expect(createCalls(f)).toHaveLength(1);
    expect(f).toHaveBeenCalledTimes(1);
  });

  it('labels alanı oluşturma ekranında yoksa (400) etiketsiz bir kez daha dener', async () => {
    const f = vi.fn<JiraFetchLike>(async (u, init) => {
      if (isSearch(String(u))) return json({ issues: [] });
      if (isCreate(String(u), init)) {
        const sent = JSON.parse(String(init!.body));
        return sent.fields.labels?.includes('mobil')
          ? json({ errors: { labels: "Field 'labels' cannot be set." } }, 400)
          : json({ key: 'PAY-9' }, 201);
      }
      return json({});
    });
    const res = await client(f).submitIssue(payload());
    expect(res.status).toBe('created');
    expect(res.issueKey).toBe('PAY-9');
    expect(createCalls(f)).toHaveLength(2);
  });

  it('negatif: labels dışındaki 400 alan hataları olduğu gibi döner, ikinci istek atılmaz', async () => {
    const f = vi.fn<JiraFetchLike>(async (u, init) => {
      if (isSearch(String(u))) return json({ issues: [] });
      if (isCreate(String(u), init)) return json({ errors: { customfield_10050: 'zorunlu' } }, 400);
      return json({});
    });
    const res = await client(f).submitIssue(payload());
    expect(res.status).toBe('failed');
    expect(res.fieldErrors).toEqual({ customfield_10050: 'zorunlu' });
    expect(createCalls(f)).toHaveLength(1);
  });

  it('her Jira isteği zaman aşımı sinyali taşır ve yönlendirme izlemez', async () => {
    const f = vi.fn<JiraFetchLike>(async (u, init) => (isCreate(String(u), init) ? json({ key: 'PAY-1' }, 201) : json({ issues: [] })));
    await client(f).submitIssue(payload());
    for (const [, init] of f.mock.calls) {
      expect(init?.signal).toBeInstanceOf(AbortSignal);
      expect(init?.redirect).toBe('manual');
    }
  });
});

describe('retryArtifacts — var olan ek ve linkleri tekrar yüklemez', () => {
  // 'hello' = 5 bayt
  const att = (filename: string, sizeBytes = 5) => ({ id: filename, filename, mimeType: 'text/plain', base64Content: 'aGVsbG8=', sizeBytes });
  const existing = {
    fields: {
      attachment: [{ filename: 'a.png', size: 5 }, { filename: 'c.png', size: 7 }],
      issuelinks: [{ type: { name: 'Relates' }, outwardIssue: { key: 'PAY-1420' } }],
    },
  };
  const mk = () =>
    vi.fn<JiraFetchLike>(async (u, init) => {
      const url = String(u);
      if (url.includes('/rest/api/2/issue/PAY-1?fields=')) return json(existing);
      if (url.endsWith('/attachments')) return json([{ id: '1' }]);
      if (url.endsWith('/issueLink')) return new Response('', { status: 201 });
      return json({});
    });
  const uploads = (f: ReturnType<typeof mk>) => f.mock.calls.filter(([u]) => String(u).endsWith('/attachments'));

  it('pozitif: aynı ad ve boyuttaki ek ile aynı tür/hedefteki link atlanır; yenileri yüklenir', async () => {
    const f = mk();
    const res = await client(f).retryArtifacts(
      'PAY-1',
      [att('a.png'), att('b.png')],
      [
        { targetIssueKey: 'PAY-1420', linkTypeName: 'Relates', direction: 'outward' },
        { targetIssueKey: 'PAY-2000', linkTypeName: 'Relates', direction: 'outward' },
      ],
    );
    expect(res.status).toBe('created');
    expect(uploads(f)).toHaveLength(1);
    expect(f.mock.calls.filter(([u]) => String(u).endsWith('/issueLink'))).toHaveLength(1);
    expect(res.attachmentResults.map((r) => [r.filename, r.ok])).toEqual([['a.png', true], ['b.png', true]]);
  });

  it('negatif: aynı ad ama farklı boyutlu ek (güncellenmiş görsel) yeniden yüklenir', async () => {
    const f = mk();
    await client(f).retryArtifacts('PAY-1', [att('c.png')], []); // Jira'da c.png 7 bayt, bizimki 5 bayt
    expect(uploads(f)).toHaveLength(1);
  });

  it('mevcut ekler doğrulanamıyorsa yeniden yüklemeyi bekletir', async () => {
    const f = vi.fn<JiraFetchLike>(async (u) => {
      const url = String(u);
      if (url.includes('?fields=')) return new Response('boom', { status: 500 });
      if (url.endsWith('/attachments')) return json([{ id: '1' }]);
      return json({});
    });
    const result = await client(f).retryArtifacts('PAY-1', [att('a.png')], []);
    expect(result).toMatchObject({ status: 'partial', attachmentResults: [{ filename: 'a.png', ok: false }] });
    expect(uploads(f as ReturnType<typeof mk>)).toHaveLength(0);
  });
});
