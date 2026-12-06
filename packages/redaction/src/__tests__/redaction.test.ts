import { describe, expect, it } from 'vitest';
import type { EvidenceBundle } from '@qa-copilot/core';
import {
  isValidLuhn,
  isValidTckn,
  isValidTrIban,
  redactEvidenceBundle,
  redactHeaders,
  redactObject,
  redactText,
} from '../index.js';

describe('@qa-copilot/redaction — Checksum Doğrulayıcılar (Pozitif + Negatif)', () => {
  it('TCKN: algoritmik olarak geçerli sentetik TCKN pozitif, 11 haneli sipariş no ve 0 ile başlayanlar negatif', () => {
    expect(isValidTckn('10000000146')).toBe(true);
    expect(isValidTckn('12345678950')).toBe(true);
    expect(isValidTckn('10000000147')).toBe(false); // yanlış 11. hane
    expect(isValidTckn('01234567890')).toBe(false); // 0 ile başlayamaz
    expect(isValidTckn('1234567890')).toBe(false); // 10 hane
  });

  it('IBAN (TR): Mod-97 geçerli IBAN pozitif, checksum tutmayan TR dizgesi negatif', () => {
    expect(isValidTrIban('TR330006100519786457841326')).toBe(true);
    expect(isValidTrIban('TR33 0006 1005 1978 6457 8413 26')).toBe(true);
    expect(isValidTrIban('TR990006100519786457841326')).toBe(false);
    expect(isValidTrIban('TR3300061005')).toBe(false);
  });

  it('Kredi Kartı (Luhn): geçerli test kartı pozitif, Luhn geçmeyen 16 haneli takip no negatif', () => {
    expect(isValidLuhn('4111111111111111')).toBe(true);
    expect(isValidLuhn('4111-1111-1111-1111')).toBe(true);
    expect(isValidLuhn('4111-1111-1111-1112')).toBe(false);
  });
});

describe('@qa-copilot/redaction — Metin Maskeleme (Pozitif + Negatif + Tutarlı Yer Tutucular)', () => {
  it('geçerli TCKN maskelenir ama 11 haneli sipariş numarası dokunulmadan kalır', () => {
    const input = 'Müşteri TCKN: 10000000146, Sipariş No: 10000000147';
    const { sanitized, report } = redactText(input);

    expect(sanitized).toContain('[REDACTED:TCKN_1]');
    expect(sanitized).not.toContain('10000000146');
    expect(sanitized).toContain('10000000147'); // false-positive koruması!
    expect(report.byCategory['TCKN']).toBe(1);
  });

  it('boşluklu/boşluksuz geçerli TR IBAN maskelenir, geçersiz TR referansı korunur', () => {
    const input = 'Hesap: TR33 0006 1005 1978 6457 8413 26 | Ref: TR990006100519786457841326';
    const { sanitized, report } = redactText(input);

    expect(sanitized).toContain('[REDACTED:IBAN_1]');
    expect(sanitized).not.toContain('0006 1005 1978');
    expect(sanitized).toContain('TR990006100519786457841326');
    expect(report.byCategory['IBAN']).toBe(1);
  });

  it('Luhn geçerli kart maskelenir, Luhn geçmeyen 16 haneli numara korunur', () => {
    const input = 'Kart: 4111-1111-1111-1111 | Takip: 4111-1111-1111-1112';
    const { sanitized, report } = redactText(input);

    expect(sanitized).toContain('[REDACTED:CREDIT_CARD_1]');
    expect(sanitized).not.toContain('4111-1111-1111-1111');
    expect(sanitized).toContain('4111-1111-1111-1112');
    expect(report.byCategory['CREDIT_CARD']).toBe(1);
  });

  it('JWT, Bearer token, API key ve Private Key bloklarını maskeler; masum kısa metinleri korur', () => {
    const syntheticJwt = ['eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9', 'eyJzdWIiOiIxMjM0NTY3ODkwIn0', 'dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U'].join('.');
    const syntheticAws = ['AKIA', 'IOSFODNN7EXAMPLE'].join('');
    const syntheticKey = [
      ['-----BEGIN', 'RSA PRIVATE KEY-----'].join(' '),
      'MIIEowIBAAKCAQEAsyntheticBlockLine1',
      ['-----END', 'RSA PRIVATE KEY-----'].join(' '),
    ].join('\n');

    const input = `auth=Bearer ${syntheticJwt}\nkey=${syntheticAws}\n${syntheticKey}\nstatus=OK`;
    const { sanitized, report } = redactText(input);

    expect(sanitized).not.toContain(syntheticJwt);
    expect(sanitized).not.toContain(syntheticAws);
    expect(sanitized).not.toContain('MIIEowIBAAKCAQEA');
    expect(sanitized).toContain('[REDACTED:JWT_1]');
    expect(sanitized).toContain('[REDACTED:API_KEY_1]');
    expect(sanitized).toContain('[REDACTED:PRIVATE_KEY_1]');
    expect(sanitized).toContain('status=OK');
    expect(report.totalRedactions).toBeGreaterThanOrEqual(3);
  });

  it('E-posta ve TR telefon numarasını maskeler; sürüm/tarih sayılarını bozmaz', () => {
    const input = 'İletişim: ahmet.ornek@test.internal, Tel: +90 532 123 45 67, Sürüm: 4.12.0, Tarih: 2026-12-03';
    const { sanitized, report } = redactText(input);

    expect(sanitized).toContain('[REDACTED:EMAIL_1]');
    expect(sanitized).toContain('[REDACTED:PHONE_TR_1]');
    expect(sanitized).not.toContain('ahmet.ornek@test.internal');
    expect(sanitized).not.toContain('532 123 45 67');
    expect(sanitized).toContain('4.12.0');
    expect(sanitized).toContain('2026-12-03');
    expect(report.byCategory['EMAIL']).toBe(1);
    expect(report.byCategory['PHONE_TR']).toBe(1);
  });

  it('aynı hassas değer birden fazla yerde geçerse tutarlı yer tutucu kullanır, farklı değerde numarayı artırır', () => {
    const input = 'first=ali@test.internal second=veli@test.internal repeat=ali@test.internal';
    const { sanitized } = redactText(input);

    expect(sanitized).toBe('first=[REDACTED:EMAIL_1] second=[REDACTED:EMAIL_2] repeat=[REDACTED:EMAIL_1]');
  });

  it('ekip özel regex kuralını (ör. M-12345678 müşteri no) uygular ve eşleşmeyen kodu korur', () => {
    const input = 'Müşteri M-87654321 için kupon KAMPANYA50 denendi';
    const { sanitized, report } = redactText(input, {
      customRules: [
        { name: 'MUSTERI_NO', pattern: '\\bM-[0-9]{8}\\b', placeholderPrefix: 'CUSTOMER_ID' },
      ],
    });

    expect(sanitized).toContain('[REDACTED:CUSTOMER_ID_1]');
    expect(sanitized).not.toContain('M-87654321');
    expect(sanitized).toContain('KAMPANYA50');
    expect(report.byCategory['CUSTOM']).toBe(1);
  });
});

describe('@qa-copilot/redaction — Yapısal Maskeleme (HTTP Header + Recursive JSON)', () => {
  it('hassas HTTP başlıklarını büyük/küçük harf duyarsız maskeler, Content-Type/Accept başlıklarını korur', () => {
    const headers = {
      Authorization: 'Bearer my-secret-token',
      'x-api-key': 'internal-api-key-999',
      Cookie: 'sessionId=abc123',
      'Content-Type': 'application/json',
      Accept: '*/*',
    };

    const { sanitized, report } = redactHeaders(headers);
    expect(sanitized['Authorization']).toBe('[REDACTED:HEADER_SECRET_1]');
    expect(sanitized['x-api-key']).toBe('[REDACTED:HEADER_SECRET_2]');
    expect(sanitized['Cookie']).toBe('[REDACTED:HEADER_SECRET_3]');
    expect(sanitized['Content-Type']).toBe('application/json');
    expect(sanitized['Accept']).toBe('*/*');
    expect(report.byCategory['HEADER_SECRET']).toBe(3);
  });

  it('iç içe JSON nesnelerinde hassas anahtarları maskeler, masum iş verilerini korur', () => {
    const payload = {
      orderId: 'ORD-42',
      status: 500,
      user: {
        password: 'MySecretPassword!',
        otp: '654321',
        nested: {
          access_token: 'tok-999',
          email: 'test@kurum.internal',
          role: 'qa-engineer',
        },
      },
    };

    const { sanitized, report } = redactObject(payload);
    expect(sanitized.orderId).toBe('ORD-42');
    expect(sanitized.status).toBe(500);
    expect(sanitized.user.password).toMatch(/^\[REDACTED:JSON_SECRET_\d+\]$/);
    expect(sanitized.user.otp).toMatch(/^\[REDACTED:JSON_SECRET_\d+\]$/);
    expect(sanitized.user.nested.access_token).toMatch(/^\[REDACTED:JSON_SECRET_\d+\]$/);
    expect(sanitized.user.nested.email).toBe('[REDACTED:EMAIL_1]');
    expect(sanitized.user.nested.role).toBe('qa-engineer');
    expect(report.totalRedactions).toBe(4);
  });
});

describe('@qa-copilot/redaction — EvidenceBundle Uçtan Uca Maskeleme', () => {
  it('ağ isteğinin kodlanmış kişisel verisini maskeler ve masum yol parçalarını korur', () => {
    const bundle: EvidenceBundle = {
      id: 'network-request', createdAt: '2026-12-06T10:00:00.000Z', channel: 'web',
      environment: { platform: 'web' }, steps: [], files: [], networkErrors: [], consoleErrors: [], noiseFilteredCount: 0,
      networkRequests: [{
        id: 'request-1', timestamp: '2026-12-06T10:00:00.000Z', method: 'GET', status: 200,
        url: 'https://test.example/inbox%3Fpreview/kisi%40example.test/orders%2F42?detail=hidden',
        responsePreview: '{"email":"kisi@example.test","order":"10000000147"}',
      }],
    };
    const { sanitized } = redactEvidenceBundle(bundle);
    expect(sanitized.networkRequests?.[0]).toMatchObject({
      url: 'https://test.example/inbox%3Fpreview/[REDACTED:EMAIL_1]/orders%2F42',
      responsePreview: '{"email":"[REDACTED:EMAIL_1]","order":"10000000147"}',
    });
    expect(redactEvidenceBundle(sanitized).sanitized.networkRequests).toEqual(sanitized.networkRequests);
  });

  it('tüm kanıt paketini (not, adımlar, network headers/bodies, console, dosyalar) sıfır sızıntıyla temizler', () => {
    const syntheticJwt = ['eyJhbGciOiJIUzI1NiJ9', 'eyJ1c2VyIjoiYWxpIn0', 'signatureValue1234567890'].join('.');
    const bundle: EvidenceBundle = {
      id: 'b-1',
      createdAt: '2026-12-03T18:00:00.000Z',
      channel: 'web',
      environment: {
        platform: 'web',
        browser: 'Chrome 131',
        url: 'https://shop.test.internal/checkout?token=topsecret123&coupon=KAMPANYA50',
      },
      userNote: 'ahmet@test.internal hesabı ile denedim',
      steps: [
        { id: 's1', timestamp: '14:20:03', action: 'click', label: 'Kuponu Uygula' },
      ],
      networkErrors: [
        {
          id: 'n1',
          timestamp: '14:20:07',
          method: 'POST',
          url: 'https://shop.test.internal/api/cart/coupon',
          status: 500,
          requestHeaders: {
            Authorization: `Bearer ${syntheticJwt}`,
            'Content-Type': 'application/json',
          },
          requestBody: JSON.stringify({
            coupon: 'KAMPANYA50',
            email: 'ahmet@test.internal',
            tckn: '10000000146',
            cvv: '987',
          }),
          responseBody: '{"error":"NullPointerException","traceId":"tr-991a"}',
        },
      ],
      consoleErrors: [
        { id: 'c1', timestamp: '14:20:07', level: 'error', message: 'TypeError for ahmet@test.internal' },
      ],
      files: [
        {
          id: 'f1',
          name: 'coupon.curl',
          mimeType: 'text/plain',
          sizeBytes: 120,
          kind: 'curl',
          contentText: `curl -H "Authorization: Bearer ${syntheticJwt}" https://shop.test.internal/api`,
        },
      ],
      noiseFilteredCount: 38,
    };

    const { sanitized, report } = redactEvidenceBundle(bundle);
    const serialized = JSON.stringify(sanitized);

    // Sıfır sızıntı doğrulaması
    expect(serialized).not.toContain(syntheticJwt);
    expect(serialized).not.toContain('ahmet@test.internal');
    expect(serialized).not.toContain('10000000146');
    expect(serialized).not.toContain('987');
    expect(serialized).not.toContain('topsecret123');

    // Masum iş verisi korunmuş olmalı
    expect(serialized).toContain('KAMPANYA50');
    expect(serialized).toContain('tr-991a');
    expect(serialized).toContain('NullPointerException');

    // Tutarlı yer tutucu: ahmet@test.internal hem userNote hem consoleError hem requestBody'de aynı ID'yi almalı
    expect(sanitized.userNote).toContain('[REDACTED:EMAIL_1]');
    expect(sanitized.consoleErrors[0]?.message).toContain('[REDACTED:EMAIL_1]');

    // Orijinal girdi nesnesi mutasyona uğramamalı
    expect(bundle.userNote).toContain('ahmet@test.internal');
    expect(report.totalRedactions).toBeGreaterThanOrEqual(5);
  });
});

describe('RedactionOptions — açık undefined varsayılan (AÇIK) sayılır', () => {
  // Eklenti mesajı Zod'dan geçince isteğe bağlı alanlar açık `undefined` olarak gelebilir; maskeleme kapanmamalı
  const text = 'TCKN 10000000146, e-posta ali@kurum.internal, sipariş 10000000147';

  it('pozitif: tüm yerleşik bayraklar undefined iken TCKN ve e-posta maskelenir', () => {
    const { sanitized } = redactText(text, {
      enableBuiltinTckn: undefined,
      enableBuiltinEmail: undefined,
      customRules: undefined,
    });
    expect(sanitized).not.toContain('10000000146');
    expect(sanitized).not.toContain('ali@kurum.internal');
  });

  it('negatif: yalnız false kapatır; masum sipariş numarası undefined ile de korunur', () => {
    expect(redactText(text, { enableBuiltinTckn: false }).sanitized).toContain('10000000146');
    expect(redactText(text, { enableBuiltinTckn: undefined }).sanitized).toContain('10000000147');
  });
});
