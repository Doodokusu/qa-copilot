import { describe, expect, it } from 'vitest';
import type { EvidenceBundle } from '@qa-copilot/core';
import { redactEvidenceBundle } from '@qa-copilot/redaction';
import { describeRedactionLocation } from '../redaction-location.js';

/** Testçinin görmemesi gereken iç yol parçaları: şema alan adları, dizi indeksleri. */
const TECHNICAL = /networkErrors|consoleErrors|requestHeaders|responseHeaders|requestBody|responseBody|errorText|contentText|environment\.|userNote|steps\[|files\[|\[\d+\]|\w\(/;

const ctx: Pick<EvidenceBundle, 'networkErrors' | 'files'> = {
  networkErrors: [
    {
      id: 'n1',
      timestamp: '2026-12-05T10:00:00Z',
      method: 'POST',
      url: 'https://shop.test.internal/api/checkout?token=[REDACTED:QUERY_SECRET_1]',
      status: 500,
    },
  ],
  files: [{ id: 'f1', name: 'network.har', mimeType: 'application/json', sizeBytes: 10, kind: 'har' }],
};

describe('describeRedactionLocation: maskelenen verinin yeri testçi dilinde', () => {
  it('ağ hatası: istek yöntemi ve yolu (sorgu olmadan) ile hangi bölüm olduğu', () => {
    expect(describeRedactionLocation('networkErrors[0].requestHeaders (Authorization)', ctx)).toBe(
      'Ağ hatası POST /api/checkout, istek başlığı (Authorization)',
    );
    expect(describeRedactionLocation('networkErrors[0].responseHeaders (Set-Cookie)', ctx)).toBe(
      'Ağ hatası POST /api/checkout, yanıt başlığı (Set-Cookie)',
    );
    expect(describeRedactionLocation('networkErrors[0].url?token', ctx)).toBe(
      'Ağ hatası POST /api/checkout, istek adresi (token parametresi)',
    );
    expect(describeRedactionLocation('networkErrors[0].errorText', ctx)).toBe(
      'Ağ hatası POST /api/checkout, hata metni',
    );
  });

  it('gövde içindeki JSON alanı: yalnızca alan adı, dizi indeksi ve iç yol olmadan', () => {
    expect(describeRedactionLocation('networkErrors[0].requestBody.customer.email', ctx)).toBe(
      'Ağ hatası POST /api/checkout, istek gövdesi (email alanı)',
    );
    expect(describeRedactionLocation('networkErrors[0].responseBody.items[2].card', ctx)).toBe(
      'Ağ hatası POST /api/checkout, yanıt gövdesi (card alanı)',
    );
    expect(describeRedactionLocation('networkErrors[0].responseBody', ctx)).toBe(
      'Ağ hatası POST /api/checkout, yanıt gövdesi',
    );
  });

  it('bağlam yoksa ya da indeks bağlamda yoksa sıra numarasıyla anlatır', () => {
    expect(describeRedactionLocation('networkErrors[0].requestBody')).toBe('Ağ hatası 1, istek gövdesi');
    expect(describeRedactionLocation('networkErrors[4].requestBody', ctx)).toBe('Ağ hatası 5, istek gövdesi');
  });

  it('konsol hatası, yeniden üretme adımı, sayfa adresi, ortam ve test notu', () => {
    expect(describeRedactionLocation('consoleErrors[1].message')).toBe('Konsol hatası 2, mesaj');
    expect(describeRedactionLocation('consoleErrors[0].stack')).toBe('Konsol hatası 1, hata yığını');
    expect(describeRedactionLocation('consoleErrors[0].source?session')).toBe(
      'Konsol hatası 1, kaynak adresi (session parametresi)',
    );
    // "Adım 2" akıştaki ekran adıyla karışmasın diye adımın türü yazılır
    expect(describeRedactionLocation('steps[1].target')).toBe('Yeniden üretme adımı 2, tıklanan öğe');
    expect(describeRedactionLocation('steps[0].url?code')).toBe('Yeniden üretme adımı 1, adres (code parametresi)');
    expect(describeRedactionLocation('environment.url?token')).toBe('Sayfa adresi (token parametresi)');
    expect(describeRedactionLocation('environment.url')).toBe('Sayfa adresi');
    expect(describeRedactionLocation('environment.browser')).toBe('Ortam bilgisi, tarayıcı');
    expect(describeRedactionLocation('userNote')).toBe('Test notu');
  });

  it('dosya: dosya adıyla; HAR gibi iç içe yapılarda iç yol gösterilmez', () => {
    expect(describeRedactionLocation('files[0](network.har)', ctx)).toBe('Dosya network.har, içerik');
    expect(
      describeRedactionLocation('files[0](network.har).log.entries[3].request.headers[2].value', ctx),
    ).toBe('Dosya network.har, içerik (headers alanı)');
    // Motorun HAR { name, value } çifti için ürettiği gerçek biçim: `…headers[0](Cookie)`
    expect(
      describeRedactionLocation('files[0](network.har).log.entries[0].request.headers[0](Cookie)', ctx),
    ).toBe('Dosya network.har, içerik (Cookie alanı)');
    expect(describeRedactionLocation('networkErrors[0].requestBody.headers[1](Authorization)', ctx)).toBe(
      'Ağ hatası POST /api/checkout, istek gövdesi (Authorization alanı)',
    );
    expect(describeRedactionLocation('files[0].name', ctx)).toBe('Dosya network.har, dosya adı');
    expect(describeRedactionLocation('files[0].contentText', ctx)).toBe('Dosya network.har, içerik');
    expect(describeRedactionLocation('files[3].contentText')).toBe('Dosya 4, içerik');
  });

  it('önceden maskelenmiş değer taraması (nokta ile başlık adı) aynı dile çevrilir', () => {
    expect(describeRedactionLocation('networkErrors[0].requestHeaders.Authorization', ctx)).toBe(
      'Ağ hatası POST /api/checkout, istek başlığı (Authorization)',
    );
  });

  it('uzun yol kısaltılır; çözümlenemeyen adres ham hâliyle değil sorgusuz yazılır', () => {
    const long = { ...ctx, networkErrors: [{ ...ctx.networkErrors[0]!, url: `/api/${'a'.repeat(80)}?x=1` }] };
    const out = describeRedactionLocation('networkErrors[0].requestBody', long);
    expect(out.length).toBeLessThan(80);
    expect(out).toContain('…');
    expect(out).not.toContain('?x=1');
  });

  it('tanımadığı yolu uydurmaz: olduğu gibi döner', () => {
    expect(describeRedactionLocation('text')).toBe('text');
    expect(describeRedactionLocation('somethingElse.deep')).toBe('somethingElse.deep');
  });

  it('gerçek motorun ürettiği her yer teknik yol içermez (uçtan uca)', () => {
    const secret = ['ey', 'J0eXAiOiJKV1QiLCJhbGciOiJIUzI1NiJ9', '.eyJzdWIiOiIxIn0', '.c2lnbmF0dXJl'].join('');
    const bundle: EvidenceBundle = {
      id: 'b1',
      createdAt: '2026-12-05T10:00:00Z',
      channel: 'web',
      environment: { platform: 'web', url: 'https://shop.test.internal/checkout?token=abc123secret', browser: 'Chrome' },
      userNote: 'Müşteri ali.veli@example.com ile denendi',
      steps: [
        { id: 's1', timestamp: '2026-12-05T10:00:01Z', action: 'click', label: 'Öde', url: 'https://shop.test.internal/pay?code=xyz987' },
      ],
      networkErrors: [
        {
          id: 'n1',
          timestamp: '2026-12-05T10:00:02Z',
          method: 'POST',
          url: 'https://shop.test.internal/api/checkout?token=abc123secret',
          status: 500,
          requestHeaders: { Authorization: `Bearer ${secret}` },
          responseHeaders: { 'Set-Cookie': 'sid=abcdef123456' },
          requestBody: JSON.stringify({ customer: { email: 'ali.veli@example.com' }, items: [{ iban: 'TR330006100519786457841326' }] }),
          errorText: `token ${secret}`,
        },
      ],
      consoleErrors: [
        { id: 'c1', timestamp: '2026-12-05T10:00:03Z', level: 'error', message: `Hata: ${secret}`, stack: `at x (${secret})` },
      ],
      files: [
        {
          id: 'f1',
          name: 'network.har',
          mimeType: 'application/json',
          sizeBytes: 100,
          kind: 'har',
          contentText: JSON.stringify({ log: { entries: [{ request: { headers: [{ name: 'Cookie', value: 'sid=abcdef123456' }] } }] } }),
        },
        { id: 'f2', name: 'not.txt', mimeType: 'text/plain', sizeBytes: 10, kind: 'text', contentText: 'mail ali.veli@example.com' },
      ],
      noiseFilteredCount: 0,
    };
    const { sanitized, report } = redactEvidenceBundle(bundle);
    expect(report.findings.length).toBeGreaterThan(8);
    for (const f of report.findings) {
      const text = describeRedactionLocation(f.location, sanitized);
      expect(text, `${f.location} → ${text}`).not.toMatch(TECHNICAL);
    }
  });
});
