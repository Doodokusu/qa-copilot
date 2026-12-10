import { describe, expect, it } from 'vitest';
import { redactText } from '../index.js';

/**
 * v0.4.1 denetim bulguları (docs/13): G3 Windows cmd cURL sırları, G6 Türkçe ve yaygın parola biçimleri,
 * G7 yüzde kodlamalı e-posta ve telefon. Her kural için pozitif ve negatif örnek (AGENTS.md §3).
 */
const mask = (text: string) => redactText(text).sanitized;

describe('G3 — Chrome "Copy as cURL (cmd)" çıktısı', () => {
  const cmd = [
    'curl ^"https://shop.test/api/cart^" ^',
    '  -H ^"accept: application/json^" ^',
    '  -H ^"x-api-key: abcDEF123456xyz^" ^',
    '  -b ^"JSESSIONID=s3cr3tSESSION99; theme=dark^" ^',
    '  --data-raw ^"^{^\\^"sifre^\\^":^\\^"Gizli123^\\^",^\\^"adet^\\^":2^}^"',
  ].join('\n');

  it('pozitif: çerez, gizli başlık ve gövdedeki parola maskelenir; cmd tırnakları korunur', () => {
    const out = mask(cmd);
    expect(out).not.toContain('s3cr3tSESSION99');
    expect(out).not.toContain('abcDEF123456xyz');
    expect(out).not.toContain('Gizli123');
    expect(out).toMatch(/-b \^"\[REDACTED:HEADER_SECRET_\d+\]\^"/);
    expect(out).toMatch(/-H \^"x-api-key: \[REDACTED:HEADER_SECRET_\d+\]\^"/);
  });

  it('negatif: hassas olmayan başlık, adres ve diğer gövde alanı değişmez', () => {
    const out = mask(cmd);
    expect(out).toContain('-H ^"accept: application/json^"');
    expect(out).toContain('curl ^"https://shop.test/api/cart^"');
    expect(out).toContain('^\\^"adet^\\^":2');
  });

  it('negatif: bash biçimi aynen eskisi gibi maskelenir', () => {
    const out = mask(`curl 'https://a.test' -H 'accept: */*' -b 'sid=abcdef123456'`);
    expect(out).toContain(`-H 'accept: */*'`);
    expect(out).toMatch(/-b '\[REDACTED:HEADER_SECRET_\d+\]'/);
  });
});

describe('G6 — Türkçe ve yaygın parola biçimleri', () => {
  const positives: Array<[string, string]> = [
    ['{"sifre":"Gizli123"}', 'Gizli123'],
    ['{"parola":"Gizli123"}', 'Gizli123'],
    ['{"yeniSifre":"Gizli123"}', 'Gizli123'],
    ['{"user":{"pass":"Gizli123"}}', 'Gizli123'],
    ['sifre=Gizli123&kullanici=ali', 'Gizli123'],
    ['ERROR login failed password: Hunter2!', 'Hunter2!'],
    ['DB_PASSWORD: Hunter2!', 'Hunter2!'],
    ["payload {'password': 'Hunter2!'}", 'Hunter2!'],
  ];
  for (const [input, secret] of positives) {
    it(`pozitif: ${input}`, () => {
      expect(mask(input)).not.toContain(secret);
    });
  }

  it('pozitif: JSON gövde nesnesi içinde de maskelenir (anahtar adı korunur)', () => {
    const out = mask('{"kullanici":"ali","sifre":"Gizli123"}');
    expect(out).toContain('"kullanici":"ali"');
    expect(out).toMatch(/"sifre":"\[REDACTED:JSON_SECRET_\d+\]"/);
  });

  const negatives = [
    '{"passport":"U12345678"}',
    '{"sifreDegistirmeTarihi":"2024-05-01"}',
    'Content-Type: application/json',
    'Invalid token: please sign in again',
    'Şifre alanı boş bırakılamaz',
  ];
  for (const input of negatives) {
    it(`negatif: ${input}`, () => {
      expect(mask(input)).toBe(input);
    });
  }
});

describe('G7 — yüzde kodlamalı e-posta ve telefon', () => {
  it('pozitif: adres sorgusundaki %40 e-posta maskelenir; diğer parametre kodlaması korunur', () => {
    const out = mask('https://shop.test/api/users?email=ali%40example.com&q=%C3%A7anta');
    expect(out).not.toMatch(/ali/i);
    expect(out).toContain('&q=%C3%A7anta');
  });

  it('pozitif: form gövdesindeki %40 e-posta ve %2B90 telefon maskelenir', () => {
    const out = mask('email=ali%40example.com&telefon=%2B90+532+123+45+67&adet=2');
    expect(out).not.toContain('ali%40example.com');
    expect(out).not.toContain('532+123+45+67');
    expect(out).toContain('&adet=2');
  });

  it('pozitif: kodlanmış ve düz yazım aynı yer tutucuya bağlanır', () => {
    const out = mask('ali@example.com ve ali%40example.com');
    const labels = out.match(/\[REDACTED:EMAIL_\d+\]/g);
    expect(labels).toHaveLength(2);
    expect(new Set(labels).size).toBe(1);
  });

  const negatives = [
    'https://shop.test/search?q=100%25&page=2',
    'https://shop.test/promo?discount=50%40off',
    'Sipariş 12345678901 oluşturuldu',
    'toplam=1+2+3',
  ];
  for (const input of negatives) {
    it(`negatif: ${input}`, () => {
      expect(mask(input)).toBe(input);
    });
  }
});

describe('G7 — kodlanmış telefon yer tutucusu', () => {
  it('%2B90+532… ile +90 532 … aynı yer tutucuya bağlanır', () => {
    const out = mask('telefon=%2B90+532+123+45+67 ve +90 532 123 45 67');
    const labels = out.match(/\[REDACTED:PHONE_TR_\d+\]/g);
    expect(labels).toHaveLength(2);
    expect(new Set(labels).size).toBe(1);
  });
});

describe('süre sınırı: anahtar önekleri ve e-posta parçaları sınırlı', () => {
  it('100 KB "a.a.a…" girdisi 500 ms içinde maskelenir (önceden saniyeler sürüyordu)', () => {
    const input = 'a.'.repeat(50_000);
    const started = performance.now();
    mask(input);
    expect(performance.now() - started).toBeLessThan(500);
  });
});
