import { describe, expect, it } from 'vitest';
import { NetworkErrorSchema } from '@qa-copilot/core';
import { ingestEvidenceText } from '../ingest.js';

const har = (entries: unknown[]) => JSON.stringify({ log: { entries } });
const harEntry = (over: Record<string, unknown> = {}) => ({
  startedDateTime: '2026-12-03T10:00:00.000Z',
  time: 5,
  request: { method: 'POST', url: 'https://a.test/api' },
  response: { status: 500, content: { text: '{}' } },
  ...over,
});

describe('ingestEvidenceText — dosya/pano içeriğinin sınıflandırılması', () => {
  it('cURL: yanıt bilinmediği için uydurma 500 yazılmaz (status 0 + açıklayıcı errorText)', () => {
    const r = ingestEvidenceText("curl -X POST 'https://a.test/x' -d 'a=1'", 'req.curl', 40);
    expect(r.networkErrors).toHaveLength(1);
    expect(r.networkErrors[0]?.status).toBe(0);
    expect(r.networkErrors[0]?.errorText).toMatch(/yanıt bilinmiyor/i);
    expect(r.networkErrors[0]?.method).toBe('POST');
    expect(NetworkErrorSchema.safeParse(r.networkErrors[0]).success).toBe(true);
    expect(r.files[0]?.kind).toBe('curl');
    expect(r.level).toBe('ok');
  });

  it('cURL: -d @dosya uyarısı kullanıcıya iletilir', () => {
    const r = ingestEvidenceText('curl https://a.test -d @p.json', 'x.curl', 10);
    expect(r.notice).toMatch(/p\.json/);
    expect(r.level).toBe('warn');
  });

  it('negatif: bozuk cURL sessizce yutulmaz; neden bildirilir ve düz metin olarak eklenir', () => {
    const r = ingestEvidenceText('curl -X POST', 'bad.curl', 12);
    expect(r.networkErrors).toHaveLength(0);
    expect(r.files[0]?.kind).toBe('text');
    expect(r.level).toBe('warn');
    expect(r.notice).toMatch(/cURL ayrıştırılamadı/);
  });

  it('HAR: hatalar ve elenen sayısı bildirilir; ham dosya metni 200 KB ile sınırlanır', () => {
    const big = 'y'.repeat(300_000);
    const r = ingestEvidenceText(har([harEntry({ response: { status: 500, content: { text: big } } }), null]), 't.har', 300_100);
    expect(r.networkErrors).toHaveLength(1);
    expect(r.files[0]?.kind).toBe('har');
    expect(r.files[0]?.contentText?.length).toBeLessThan(200_100);
    expect(r.files[0]?.contentText).toContain('kırpıldı');
    expect(r.files[0]?.sizeBytes).toBe(300_100); // gerçek boyut korunur
    expect(r.notice).toMatch(/1 bozuk girdi atlandı/);
  });

  it('negatif: bozuk HAR düz metin olarak eklenir ve neden bildirilir', () => {
    const r = ingestEvidenceText('{"log":{"entries":"yok"}} "entries"', 'b.har', 30);
    expect(r.files[0]?.kind).toBe('text');
    expect(r.notice).toMatch(/HAR okunamadı/);
  });

  it('Logcat: hata satırları konsol hatası olur; hatasız metin düz metin kanıtıdır', () => {
    const log = ingestEvidenceText('12-03 14:00:00.000  1  1 E Net: timeout', 'log.txt', 40);
    expect(log.consoleErrors).toHaveLength(1);
    expect(log.files[0]?.kind).toBe('logcat');
    const plain = ingestEvidenceText('sadece bir not', 'not.txt', 14);
    expect(plain.consoleErrors).toHaveLength(0);
    expect(plain.files[0]?.kind).toBe('text');
  });

  it('dosya kimlikleri benzersizdir (aynı milisaniyede art arda çağrı)', () => {
    const ids = new Set(Array.from({ length: 50 }, () => ingestEvidenceText('not', 'a.txt', 3).files[0]!.id));
    expect(ids.size).toBe(50);
  });

  it('boş içerik: hiçbir şey eklenmez ve uyarı verilir', () => {
    const r = ingestEvidenceText('   \n ', 'bos.txt', 0);
    expect(r.files).toHaveLength(0);
    expect(r.level).toBe('warn');
  });
});
