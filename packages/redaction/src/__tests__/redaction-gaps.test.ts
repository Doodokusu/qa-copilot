import { describe, expect, it } from 'vitest';
import { redactHeaders, redactObject, redactText } from '../index.js';

describe('Serbest metinde opak Bearer/Basic token', () => {
  it('pozitif: cURL/log satırındaki opak Bearer token maskelenir', () => {
    const { sanitized } = redactText('Authorization: Bearer abc123opaqueTOKEN9999 gönderildi');
    expect(sanitized).not.toContain('abc123opaqueTOKEN9999');
    expect(sanitized).toContain('Bearer [REDACTED:HEADER_SECRET_1]');
    expect(sanitized).toContain('gönderildi');
  });

  it('pozitif: Basic auth değeri maskelenir', () => {
    // Sentetik değer parçalı üretilir (gitleaks yanlış pozitifini önlemek için)
    const syntheticBasic = ['dXNlcjpw', 'YXNzMTIz'].join('');
    const { sanitized } = redactText(['curl -H "Authorization:', 'Basic', `${syntheticBasic}"`].join(' '));
    expect(sanitized).not.toContain(syntheticBasic);
  });

  it('negatif: sıradan cümledeki "Bearer authentication" korunur', () => {
    const input = 'Bearer authentication failed for the request';
    expect(redactText(input).sanitized).toBe(input);
  });

  it('JWT zaten maskeliyse çift maskeleme yapılmaz', () => {
    const jwt = ['eyJhbGciOiJIUzI1NiJ9', 'eyJ1c2VyIjoiYWxpIn0', 'signatureValue1234567890'].join('.');
    const { sanitized } = redactText(`Bearer ${jwt}`);
    expect(sanitized).toBe('Bearer [REDACTED:JWT_1]');
  });
});

describe('Serbest metinde key=value sırları', () => {
  it('pozitif: password=… ve prefix’li anahtarlar (userPassword, access_token) maskelenir', () => {
    const { sanitized } = redactText('password=Hunter2!&user=ali&userPassword=abc999&access_token=zzz111');
    expect(sanitized).not.toContain('Hunter2!');
    expect(sanitized).not.toContain('abc999');
    expect(sanitized).not.toContain('zzz111');
    expect(sanitized).toContain('user=ali');
  });

  it('pozitif: tırnaklı key="value" ve key=\'value\' sırları tırnak korunarak maskelenir', () => {
    const { sanitized } = redactText(
      `cli --cfg password="My Secret 123" api_key='gizli_anahtar_99' user="ali"`,
    );
    expect(sanitized).not.toContain('My Secret 123');
    expect(sanitized).not.toContain('gizli_anahtar_99');
    expect(sanitized).toContain('password="[REDACTED:JSON_SECRET_1]"');
    expect(sanitized).toContain("api_key='[REDACTED:JSON_SECRET_2]'");
    expect(sanitized).toContain('user="ali"');
  });

  it('negatif: tokenizer=fast, passwordPolicy="strict" ve boş değerler (secret=, password="") korunur', () => {
    const input = `tokenizer=fast passwordPolicy="strict" secret= password="" api_key=''`;
    expect(redactText(input).sanitized).toBe(input);
  });

  it('zaten maskelenmiş değer tekrar maskelenmez (çıplak veya tırnaklı)', () => {
    const bare = redactText('password=[REDACTED:JSON_SECRET_9]');
    expect(bare.sanitized).toBe('password=[REDACTED:JSON_SECRET_9]');
    expect(bare.report.totalRedactions).toBe(0);

    const quoted = redactText('password="[REDACTED:JSON_SECRET_9]"');
    expect(quoted.sanitized).toBe('password="[REDACTED:JSON_SECRET_9]"');
    expect(quoted.report.totalRedactions).toBe(0);
  });
});

describe('Düz metne gömülü JSON', () => {
  it('pozitif: log satırındaki "password":"…" ve sayısal "pin": maskelenir, masum alan korunur', () => {
    const { sanitized } = redactText('body {"password":"x1y2z3","pin": 4821,"a":1} gönderildi');
    expect(sanitized).not.toContain('x1y2z3');
    expect(sanitized).not.toContain('4821');
    expect(sanitized).toContain('"a":1');
  });

  it('negatif: "tokenCount":5 ve "author":"ali" korunur', () => {
    const input = 'meta {"tokenCount":5,"author":"ali"}';
    expect(redactText(input).sanitized).toBe(input);
  });
});

describe('JSON anahtar eşleşmesi (suffix tabanlı)', () => {
  it('pozitif: userPassword, newPassword, authToken, csrfToken, clientSecret maskelenir', () => {
    const { sanitized } = redactObject({
      userPassword: 'a1',
      newPassword: 'b2',
      authToken: 'c3',
      csrfToken: 'd4',
      clientSecret: 'e5',
    });
    for (const v of Object.values(sanitized)) expect(v).toMatch(/^\[REDACTED:JSON_SECRET_\d+\]$/);
  });

  it('negatif: tokenCount, author, secretary, boolean bayrak (hasToken) korunur', () => {
    const input = { tokenCount: 5, author: 'ali', secretary: 'ayşe', hasToken: true };
    expect(redactObject(input).sanitized).toEqual(input);
  });
});

describe('HTTP başlık eşleşmesi (parça tabanlı)', () => {
  it('pozitif: X-Amz-Security-Token, X-Custom-Auth, X-Session-Id maskelenir', () => {
    const { sanitized } = redactHeaders({
      'X-Amz-Security-Token': 'zzz',
      'X-Custom-Auth': 'secret',
      'X-Session-Id': 'sess-1',
    });
    for (const v of Object.values(sanitized)) expect(v).toMatch(/^\[REDACTED:HEADER_SECRET_\d+\]$/);
  });

  it('negatif: Content-Type, X-Request-Id, X-Author, Access-Control-Allow-Credentials korunur', () => {
    const input = {
      'Content-Type': 'application/json',
      'X-Request-Id': 'req-42',
      'X-Author': 'ali',
      'Access-Control-Allow-Credentials': 'true',
    };
    expect(redactHeaders(input).sanitized).toEqual(input);
  });
});

describe('Ham cURL bayrakları (-u, -b, -H) ve HAR name/value maskeleme', () => {
  it('pozitif: cURL -u, -b ve hassas -H başlıkları düz metinde maskelenir', () => {
    const cmd = [
      'curl -X POST https://api.test/orders',
      ['-u', 'admin:MySecretPass!'].join(' '),
      `-b 'JSESSIONID=deadbeef99'`,
      `-H 'X-Api-Key: custom-opaque-99'`,
      `-H 'Content-Type: application/json'`,
    ].join(' ');
    const { sanitized } = redactText(cmd);
    expect(sanitized).not.toContain('MySecretPass!');
    expect(sanitized).not.toContain('deadbeef99');
    expect(sanitized).not.toContain('custom-opaque-99');
    expect(sanitized).toContain(`-H 'Content-Type: application/json'`);
  });

  it('negatif: git push -u origin main, git checkout -b feat/x ve normal metin korunur', () => {
    const input = 'git push -u origin main && git checkout -b feat/login && Session: started';
    expect(redactText(input).sanitized).toBe(input);
  });

  it('pozitif & negatif: JSON-kaçışlı password=\\"…\\" geçerli JSON yapısını bozmadan maskelenir', () => {
    const rawJson = JSON.stringify({ note: 'login with password="MySecret123" ok' });
    const first = redactText(rawJson);
    expect(first.sanitized).not.toContain('MySecret123');
    expect(() => JSON.parse(first.sanitized)).not.toThrow();
    // İkinci geçiş idempotent olmalı (JSON bozulmaz, ek maskeleme 0)
    const second = redactText(first.sanitized);
    expect(second.sanitized).toBe(first.sanitized);
    expect(second.report.totalRedactions).toBe(0);
  });

  it('pozitif & negatif: HAR headers/cookies nesneleri hem JSON hem kırpılmış metinde maskelenir, masumlar korunur', () => {
    const harObj = {
      log: {
        entries: [
          {
            request: {
              headers: [
                { name: 'Cookie', value: 'sid=supersecret' },
                { name: 'X-Api-Key', value: 'opaque-key-77' },
                { name: 'Content-Type', value: 'application/json' },
              ],
              cookies: [{ name: 'theme_sid', value: 'cook-val-88' }],
            },
          },
        ],
      },
    };
    const { sanitized } = redactObject(harObj);
    const hdrs = sanitized.log.entries[0]!.request.headers;
    expect(hdrs[0]!.value).toMatch(/^\[REDACTED:HEADER_SECRET_\d+\]$/);
    expect(hdrs[1]!.value).toMatch(/^\[REDACTED:HEADER_SECRET_\d+\]$/);
    expect(hdrs[2]!.value).toBe('application/json');
    expect(sanitized.log.entries[0]!.request.cookies[0]!.value).toMatch(/^\[REDACTED:HEADER_SECRET_\d+\]$/);

    // Kırpılmış (geçersiz JSON) HAR metni için de çalışır
    const truncatedHar = '{"name":"Cookie","value":"sid=truncated99"},{"name":"Content-Type","value":"text/plain"';
    const textRes = redactText(truncatedHar);
    expect(textRes.sanitized).not.toContain('truncated99');
    expect(textRes.sanitized).toContain('"value":"text/plain"');
  });
});
