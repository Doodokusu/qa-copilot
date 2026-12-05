import { describe, expect, it } from 'vitest';
import type { EvidenceBundle } from '@qa-copilot/core';
import { redactEvidenceBundle, redactText } from '../index.js';

/**
 * Kural adı (`ruleName`) Adım 2'de satır başlığıdır: NE bulunduğunu testçinin diliyle söyler.
 * NEREDE bulunduğu ayrı satırdır (yer); yer zaten başlık/parametre/alan adını gösteriyorsa başlık onu tekrar etmez.
 * Gerçekçi sır literal'leri gitleaks'e takılmasın diye parçalardan kurulur.
 */
const TECHNICAL = /Deseni|Luhn|Checksum|Mod-97|Prefix|Private|PEM|Query|cURL (kimlik|çerez|başlığı)|\(-[ub]\)|Anahtar=değer|Gömülü JSON|HAR alanı|Hassas/;

const jwt = ['eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9', 'eyJzdWIiOiIxMjM0NTY3ODkwIn0', 'dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U'].join('.');
const aws = ['AKIA', 'IOSFODNN7EXAMPLE'].join('');
const pem = [['-----BEGIN', 'RSA PRIVATE KEY-----'].join(' '), 'MIIBOgIBAAJBAKj34GkxFhD90vcNLYLInFEX6Ppy1tPf9Cnzj4p4WGeKLs1Pt8Qu', ['-----END', 'RSA PRIVATE KEY-----'].join(' ')].join('\n');
const userPass = ['admin', 's3cretpass'].join(':');
const bearer = ['Bearer', 'abcDEF123456789xyz'].join(' ');

function names(text: string): string[] {
  return redactText(text).report.findings.map((f) => f.ruleName);
}

describe('Kural adları testçi dilinde (Adım 2 satır başlığı)', () => {
  it('yerleşik kurallar ne bulunduğunu yalın söyler', () => {
    expect(names('ali.veli@example.com')).toEqual(['E-posta adresi']);
    expect(names('0532 123 45 67')).toEqual(['Telefon numarası']);
    expect(names('10000000146')).toEqual(['TC kimlik numarası']);
    expect(names('TR330006100519786457841326')).toEqual(['IBAN']);
    expect(names('4111 1111 1111 1111')).toEqual(['Kart numarası']);
    expect(names(jwt)).toEqual(['Oturum belirteci (JWT)']);
    expect(names(aws)).toEqual(['API anahtarı']);
    expect(names(pem)).toEqual(['Özel şifreleme anahtarı']);
    expect(names(`Authorization ${bearer}`)).toContain('Kimlik bilgisi (Bearer)');
  });

  it('metin içinde yakalanan anahtar adı yerde görünmediği için başlıkta kalır', () => {
    expect(names('password=hunter2secret')).toEqual(['Gizli değer (password)']);
    expect(names(`curl -H 'X-Api-Key: ${['abc', '123', 'def', '456'].join('')}' https://x.test`)).toEqual([
      'Gizli başlık değeri (X-Api-Key)',
    ]);
    expect(names(`curl -u ${userPass} https://x.test`)).toEqual(['Kullanıcı adı ve parola (cURL)']);
    expect(names("curl -b 'sid=abc123def' https://x.test")).toEqual(['Çerez (cURL)']);
    expect(names('{"name":"Cookie","value":"sid=abc123def"}')).toEqual(['Gizli başlık değeri (Cookie)']);
  });

  it('yapısal başlık, sorgu parametresi ve JSON alanında ad yerde yazdığı için başlık tekrar etmez', () => {
    const bundle: EvidenceBundle = {
      id: 'b',
      createdAt: '2026-12-05T10:00:00Z',
      channel: 'web',
      environment: { platform: 'web', url: 'https://shop.test/checkout?token=abc123secret' },
      steps: [],
      networkErrors: [
        {
          id: 'n1',
          timestamp: '2026-12-05T10:00:00Z',
          method: 'POST',
          url: 'https://shop.test/api',
          status: 500,
          requestHeaders: { Cookie: 'sid=abcdef123456' },
          requestBody: JSON.stringify({ tckn: '12345' }),
        },
      ],
      consoleErrors: [],
      files: [
        {
          id: 'f1',
          name: 'a.har',
          mimeType: 'application/json',
          sizeBytes: 1,
          kind: 'har',
          contentText: JSON.stringify({ log: { entries: [{ request: { headers: [{ name: 'Authorization', value: 'xyz987654321' }] } }] } }),
        },
      ],
      noiseFilteredCount: 0,
    };
    const byLocation = Object.fromEntries(
      redactEvidenceBundle(bundle).report.findings.map((f) => [f.location, f.ruleName]),
    );
    expect(byLocation['environment.url?token']).toBe('Adresteki gizli değer');
    expect(byLocation['networkErrors[0].requestHeaders (Cookie)']).toBe('Gizli başlık değeri');
    expect(byLocation['networkErrors[0].requestBody.tckn']).toBe('Gizli alan değeri');
    expect(byLocation['files[0](a.har).log.entries[0].request.headers[0](Authorization)']).toBe('Gizli başlık değeri');
  });

  it('önceden maskelenmiş değer ve özel kural', () => {
    const bundle: EvidenceBundle = {
      id: 'b',
      createdAt: '2026-12-05T10:00:00Z',
      channel: 'web',
      environment: { platform: 'web' },
      userNote: 'Sipariş SIP-778899 ve [REDACTED:EMAIL_1]',
      steps: [],
      networkErrors: [],
      consoleErrors: [],
      files: [],
      noiseFilteredCount: 0,
    };
    const found = redactEvidenceBundle(bundle, {
      reportPreviouslyMasked: true,
      customRules: [{ name: 'Sipariş no', pattern: 'SIP-\\d{6}', placeholderPrefix: 'ORDER' }],
    }).report.findings.map((f) => f.ruleName);
    expect(found).toEqual(expect.arrayContaining(['Daha önce maskelenmiş değer', 'Özel kural: Sipariş no']));
  });

  it('hiçbir kural adı teknik/İngilizce terim taşımaz (her kural tetiklenir)', () => {
    const text = [
      'ali.veli@example.com 0532 123 45 67 10000000146 TR330006100519786457841326 4111 1111 1111 1111',
      jwt,
      aws,
      pem,
      `Authorization ${bearer}`,
      'password=hunter2secret',
      `curl -u ${userPass} -b 'sid=abc123def' -H 'X-Api-Key: ${['abc', '123', 'def', '456'].join('')}' https://x.test/a?token=abc123secret`,
      '{"name":"Cookie","value":"sid=abc123def"} {"value":"zzz111222","name":"Set-Cookie"} "data":"{\\"password\\":\\"s3cret99\\"}"',
      'Cookie: sid=raw123line',
    ].join('\n');
    const all = names(text);
    expect(all.length).toBeGreaterThan(14);
    for (const n of all) expect(n, n).not.toMatch(TECHNICAL);
  });
});
