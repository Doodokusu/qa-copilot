import { describe, expect, it, vi } from 'vitest';
import { JiraRestClient, JiraSubmissionPayloadSchema, type JiraFetchLike } from '../index.js';

const BASE = 'https://jira.kurum.internal';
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

describe('Jira idempotentlik — etiket, ön kontrol ve kurtarma', () => {
  it('pozitif: oluşturma gövdesine qacp-<id> etiketi eklenir ve mevcut etiketler korunur', async () => {
    const f = vi.fn<JiraFetchLike>(async (u, init) => {
      if (isSearch(String(u))) return json({ issues: [] });
      if (isCreate(String(u), init)) return json({ key: 'PAY-1' }, 201);
      return json({});
    });
    const res = await client(f).submitIssue(payload());
    expect(res.status).toBe('created');
    const body = JSON.parse(String(createCalls(f)[0]![1]!.body));
    expect(body.fields.labels).toEqual(['mobil', 'qacp-bundle-1']);
  });

  it('pozitif: aynı etiketli kayıt zaten varsa yeni issue açılmaz, mevcut kayıt kullanılır', async () => {
    const f = vi.fn<JiraFetchLike>(async (u) => (isSearch(String(u)) ? json({ issues: [{ key: 'PAY-77' }] }) : json({})));
    const res = await client(f).submitIssue(payload());
    expect(res.issueKey).toBe('PAY-77');
    expect(createCalls(f)).toHaveLength(0);
  });

  it('pozitif: oluşturma sırasında bağlantı koparsa JQL ile kurtarır, çift issue açmaz', async () => {
    let searches = 0;
    const f = vi.fn<JiraFetchLike>(async (u, init) => {
      if (isSearch(String(u))) return ++searches === 1 ? json({ issues: [] }) : json({ issues: [{ key: 'PAY-5' }] });
      if (isCreate(String(u), init)) throw new TypeError('fetch failed');
      return json({});
    });
    const res = await client(f).submitIssue(payload());
    expect(res.status).toBe('created');
    expect(res.issueKey).toBe('PAY-5');
    expect(createCalls(f)).toHaveLength(1);
  });

  it('pozitif: 504 gibi belirsiz sunucu hatasında da kurtarma denenir', async () => {
    let searches = 0;
    const f = vi.fn<JiraFetchLike>(async (u, init) => {
      if (isSearch(String(u))) return ++searches === 1 ? json({ issues: [] }) : json({ issues: [{ key: 'PAY-6' }] });
      if (isCreate(String(u), init)) return new Response('gateway timeout', { status: 504 });
      return json({});
    });
    expect((await client(f).submitIssue(payload())).issueKey).toBe('PAY-6');
  });

  it('negatif: bağlantı koptu ve kayıt gerçekten yoksa status=failed (güvenle tekrar denenebilir)', async () => {
    const f = vi.fn<JiraFetchLike>(async (u, init) => {
      if (isSearch(String(u))) return json({ issues: [] });
      if (isCreate(String(u), init)) throw new TypeError('fetch failed');
      return json({});
    });
    const res = await client(f).submitIssue(payload());
    expect(res.status).toBe('failed');
    expect(res.issueKey).toBeUndefined();
  });

  it('negatif: bağlantı koptu ve kontrol de yapılamıyorsa status=unknown (körlemesine tekrar denenmez)', async () => {
    const f = vi.fn<JiraFetchLike>(async (u, init) => {
      if (isSearch(String(u))) throw new TypeError('fetch failed');
      if (isCreate(String(u), init)) throw new TypeError('fetch failed');
      return json({});
    });
    const res = await client(f).submitIssue(payload());
    expect(res.status).toBe('unknown');
    expect(res.errorMessage).toMatch(/kontrol/i);
  });

  it('negatif: idempotencyKey yoksa ve bağlantı koparsa status=unknown (fırlatmaz)', async () => {
    const f = vi.fn<JiraFetchLike>(async () => {
      throw new TypeError('fetch failed');
    });
    const res = await client(f).submitIssue(payload({ idempotencyKey: undefined }));
    expect(res.status).toBe('unknown');
  });

  it('labels alanı oluşturma ekranında yoksa (400) etiketsiz bir kez daha dener', async () => {
    const f = vi.fn<JiraFetchLike>(async (u, init) => {
      if (isSearch(String(u))) return json({ issues: [] });
      if (isCreate(String(u), init)) {
        const sent = JSON.parse(String(init!.body));
        return sent.fields.labels?.includes('qacp-bundle-1')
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

  it('her Jira isteği zaman aşımı sinyali taşır', async () => {
    const f = vi.fn<JiraFetchLike>(async (u, init) => (isCreate(String(u), init) ? json({ key: 'PAY-1' }, 201) : json({ issues: [] })));
    await client(f).submitIssue(payload());
    for (const [, init] of f.mock.calls) expect(init?.signal).toBeInstanceOf(AbortSignal);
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

  it('negatif: mevcut ek sorgusu başarısız olursa her şey yüklenir (en iyi çaba)', async () => {
    const f = vi.fn<JiraFetchLike>(async (u) => {
      const url = String(u);
      if (url.includes('?fields=')) return new Response('boom', { status: 500 });
      if (url.endsWith('/attachments')) return json([{ id: '1' }]);
      return json({});
    });
    await client(f).retryArtifacts('PAY-1', [att('a.png')], []);
    expect(uploads(f as ReturnType<typeof mk>)).toHaveLength(1);
  });
});
