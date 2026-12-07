import { describe, expect, it, vi } from 'vitest';
import { ExecutionEvidenceInputSchema, JiraRestClient, type ExecutionEvidenceInput } from '../index.js';

const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const shot = { filename: 'qa-evidence-12345678-1234-1234-1234-123456789012.png', data: png };
const input: ExecutionEvidenceInput = { executionId: 'QA-10', scenarioId: 'QA-20', outcome: 'PASS', screenshots: [shot] };
const run = { id: 42, testExecKey: 'QA-10', testKey: 'QA-20', status: 'TODO', evidences: [] };

function client(fetchImpl: typeof fetch, target: 'cloud' | 'data-center' = 'data-center') {
  return new JiraRestClient({ baseUrl: 'https://jira.example.test/jira', pat: 'test-pat', target, email: 'qa@example.test', fetchImpl });
}

describe('Xray koşum kanıtı', () => {
  it.each(['PASS', 'FAIL', 'keep'] as const)('mevcut koşumu bulur ve kanıtla %s seçimini kaydeder', async (outcome) => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json(run)).mockResolvedValueOnce(new Response(null, { status: 200 }));
    await expect(client(fetchImpl).saveExecutionEvidence({ ...input, outcome })).resolves.toEqual({ executionKey: 'QA-10', scenarioKey: 'QA-20', outcome });
    expect(fetchImpl.mock.calls[0]?.[0]).toBe('https://jira.example.test/jira/rest/raven/1.0/api/testrun?testExecIssueKey=QA-10&testIssueKey=QA-20');
    const [url, init] = fetchImpl.mock.calls[1]!;
    expect(url).toBe('https://jira.example.test/jira/rest/raven/1.0/api/testrun/42');
    expect(init).toMatchObject({ method: 'PUT', redirect: 'manual', credentials: 'omit', headers: { Authorization: 'Bearer test-pat' } });
    expect(JSON.parse(init!.body as string)).toEqual({
      ...(outcome === 'keep' ? {} : { status: outcome }),
      evidences: { add: [{ filename: shot.filename, data: png, contentType: 'image/png' }] },
    });
  });

  it('sayısal Jira kimliklerini çözer, önceki denemede eklenen kanıtı yinelemez', async () => {
    const fetchImpl = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ key: 'QA-10' }))
      .mockResolvedValueOnce(Response.json({ key: 'QA-20' }))
      .mockResolvedValueOnce(Response.json({ ...run, status: 'PASS', evidences: [{ fileName: shot.filename }] }));
    await client(fetchImpl).saveExecutionEvidence({ ...input, executionId: '10010', scenarioId: '10020' });
    expect(fetchImpl.mock.calls.map(([url]) => url)).toEqual([
      'https://jira.example.test/jira/rest/api/2/issue/10010?fields=key',
      'https://jira.example.test/jira/rest/api/2/issue/10020?fields=key',
      'https://jira.example.test/jira/rest/raven/1.0/api/testrun?testExecIssueKey=QA-10&testIssueKey=QA-20',
    ]);
  });

  it('bulunamayan, başka kimliğe ait veya Cloud üzerindeki koşuma yazmaz', async () => {
    const fetchImpl = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(Response.json({ ...run, testKey: 'QA-21' }));
    await expect(client(fetchImpl).saveExecutionEvidence(input)).rejects.toThrow('koşum bulunamadı');
    await expect(client(fetchImpl).saveExecutionEvidence(input)).rejects.toThrow('koşum bulunamadı');
    await expect(client(fetchImpl, 'cloud').saveExecutionEvidence(input)).rejects.toThrow('Data Center');
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('belirsiz yazma yanıtından sonra yeniden denemede koşumu tekrar okur', async () => {
    const fetchImpl = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json(run))
      .mockRejectedValueOnce(new Error('timeout'))
      .mockResolvedValueOnce(Response.json({ ...run, status: 'PASS', evidences: [{ fileName: shot.filename }] }));
    const jira = client(fetchImpl);
    await expect(jira.saveExecutionEvidence(input)).rejects.toThrow('doğrulanamadı');
    await expect(jira.saveExecutionEvidence(input)).resolves.toMatchObject({ outcome: 'PASS' });
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it('girdi olarak Jira anahtarı ve PNG bekler', () => {
    expect(ExecutionEvidenceInputSchema.parse({ ...input, scenarioId: ' qa-20 ' }).scenarioId).toBe('QA-20');
    expect(ExecutionEvidenceInputSchema.safeParse({ ...input, executionId: '../../QA-10' }).success).toBe(false);
    expect(ExecutionEvidenceInputSchema.safeParse({ ...input, screenshots: [{ ...shot, data: 'PHN2Zz4=' }] }).success).toBe(false);
    expect(ExecutionEvidenceInputSchema.safeParse({ ...input, screenshots: [shot, shot] }).success).toBe(false);
  });
});
