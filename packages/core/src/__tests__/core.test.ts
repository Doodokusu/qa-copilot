import { describe, expect, it } from 'vitest';
import exampleTeamConfig from '../../../../config/team-config.example.json';
import {
  EvidenceBundleSchema,
  TeamConfigSchema,
  filterNetworkRequests,
  parseCurl,
  parseHar,
  parseLogcat,
  type NetworkError,
} from '../index.js';

describe('@qa-copilot/core — Zod sözleşmeleri', () => {
  it('geçerli bir EvidenceBundle nesnesini doğrular', () => {
    const result = EvidenceBundleSchema.safeParse({
      id: 'bundle-1',
      createdAt: '2026-12-03T18:00:00.000Z',
      channel: 'web',
      environment: {
        platform: 'web',
        os: 'macOS 15',
        browser: 'Chrome 131',
        url: 'https://shop.test.internal/checkout',
      },
      userNote: 'Kupon uygulanınca 500 döndü',
      steps: [
        {
          id: 's1',
          timestamp: '14:20:03',
          action: 'sensitive-input-blocked',
          label: 'CVV alanı engellendi',
          masked: true,
        },
      ],
      networkErrors: [
        {
          id: 'n1',
          timestamp: '14:20:07',
          method: 'POST',
          url: 'https://shop.test.internal/api/cart/coupon',
          status: 500,
          durationMs: 412,
        },
      ],
      consoleErrors: [],
      files: [],
      noiseFilteredCount: 38,
    });

    expect(result.success).toBe(true);
  });

  it('config/team-config.example.json dosyasını TeamConfigSchema ile doğrular', () => {
    const parsed = TeamConfigSchema.safeParse(exampleTeamConfig);
    expect(parsed.success).toBe(true);
  });

  it('Jira bloğu olmayan genel amaçlı TeamConfig geçerlidir; içinde PAT/sır bulunan config kesinlikle reddedilir', () => {
    const { jira: _omit, ...withoutJira } = exampleTeamConfig;
    expect(TeamConfigSchema.safeParse(withoutJira).success).toBe(true);

    const leakedWithPat = {
      ...exampleTeamConfig,
      jira: { ...exampleTeamConfig.jira, pat: 'should-never-be-in-team-config' },
    };
    expect(TeamConfigSchema.safeParse(leakedWithPat).success).toBe(false);
  });

  it('pozitif (v0.4.1 G5): AI adresinin sorgusunda anahtar olan ekip ayarı reddedilir', () => {
    for (const endpoint of [
      'https://generativelanguage.googleapis.com/v1beta/models/x:generateContent?key=AIzaSyA-unit-test-0000000000000000000',
      'https://r.openai.azure.com/openai?api-version=2024-10-21&api-key=abc123secret',
    ]) {
      const leaked = { ...exampleTeamConfig, llm: { ...exampleTeamConfig.llm, endpoint } };
      expect(TeamConfigSchema.safeParse(leaked).success, endpoint).toBe(false);
    }
  });

  it('negatif (v0.4.1 G5): Azure api-version adresi kabul edilir', () => {
    const endpoint = 'https://r.openai.azure.com/openai/deployments/qa/chat/completions?api-version=2024-10-21';
    const ok = { ...exampleTeamConfig, llm: { ...exampleTeamConfig.llm, endpoint } };
    expect(TeamConfigSchema.safeParse(ok).success).toBe(true);
  });
});

describe('@qa-copilot/core — Gürültü Filtresi', () => {
  it('statik varlıkları, analytics domainlerini ve 200 OK istekleri eler; 500, timeout ve GraphQL errors korur', () => {
    const sample: NetworkError[] = [
      { id: '1', timestamp: '14:00:01', method: 'GET', url: 'https://cdn.shop.test/logo.png', status: 200 },
      { id: '2', timestamp: '14:00:02', method: 'POST', url: 'https://www.google-analytics.com/g/collect', status: 500 },
      { id: '3', timestamp: '14:00:03', method: 'GET', url: 'https://shop.test/api/health', status: 200 },
      { id: '4', timestamp: '14:00:04', method: 'POST', url: 'https://shop.test/api/cart/coupon', status: 500 },
      { id: '5', timestamp: '14:00:05', method: 'GET', url: 'https://shop.test/api/timeout', status: 0, errorText: 'ERR_TIMED_OUT' },
      {
        id: '6',
        timestamp: '14:00:06',
        method: 'POST',
        url: 'https://shop.test/graphql',
        status: 200,
        responseBody: '{"data":null,"errors":[{"message":"Coupon policy null"}]}',
      },
    ];

    const { kept, filteredCount } = filterNetworkRequests(sample);
    expect(filteredCount).toBe(3);
    expect(kept.map((x) => x.id)).toEqual(['4', '5', '6']);
  });
});

describe('@qa-copilot/core — Ayrıştırıcılar (cURL, HAR, Logcat)', () => {
  it('çok satırlı cURL komutunu method, url, header ve body olarak ayrıştırır', () => {
    const authHeaderValue = ['Bearer', 'sample-token-for-unit-test'].join(' ');
    const curl = `curl -X POST 'https://api.test.internal/v2/cart/coupon' \\
      -H 'Authorization: ${authHeaderValue}' \\
      -H 'Content-Type: application/json' \\
      --data-raw '{"code":"KAMPANYA50"}'`;

    const parsed = parseCurl(curl);
    expect(parsed.method).toBe('POST');
    expect(parsed.url).toBe('https://api.test.internal/v2/cart/coupon');
    expect(parsed.headers['Authorization']).toBe(authHeaderValue);
    expect(parsed.body).toBe('{"code":"KAMPANYA50"}');
  });

  it('geçersiz cURL girdisinde anlaşılır hata fırlatır', () => {
    expect(() => parseCurl('wget https://example.com')).toThrow(/curl/i);
  });

  it('HAR 1.2 kaydından gürültüyü eleyip yalnızca başarısız API isteğini döndürür', () => {
    const har = JSON.stringify({
      log: {
        version: '1.2',
        entries: [
          {
            startedDateTime: '2026-12-03T14:00:00Z',
            time: 12,
            request: { method: 'GET', url: 'https://shop.test/app.css' },
            response: { status: 200 },
          },
          {
            startedDateTime: '2026-12-03T14:00:02Z',
            time: 412,
            request: {
              method: 'POST',
              url: 'https://shop.test/api/cart/coupon',
              headers: [{ name: 'Authorization', value: 'Bearer abc' }],
              postData: { text: '{"code":"KAMPANYA50"}' },
            },
            response: {
              status: 500,
              content: { text: '{"error":"NullPointerException"}' },
            },
          },
        ],
      },
    });

    const { errors, filteredCount } = parseHar(har);
    expect(filteredCount).toBe(1);
    expect(errors).toHaveLength(1);
    expect(errors[0]?.status).toBe(500);
    expect(errors[0]?.requestHeaders?.['Authorization']).toBe('Bearer abc');
  });

  it('Android Logcat metninden gürültülü satırları eleyip Fatal Exception ve stack trace ayıklar', () => {
    const logcat = [
      '12-03 14:18:01.100  1024  1024 I/ActivityManager: Displayed CheckoutActivity',
      '12-03 14:18:02.200  1024  1024 D/CartRepo: Fetching coupon',
      '12-03 14:18:03.450  1024  1055 E/AndroidRuntime: FATAL EXCEPTION: main',
      '  at com.app.CheckoutViewModel.applyCoupon(CheckoutViewModel.kt:219)',
      '  Caused by: java.lang.NullPointerException: finalTotal was null',
      '12-03 14:18:04.000  1024  1024 V/Metrics: flushed',
    ].join('\n');

    const { errors, filteredLines } = parseLogcat(logcat);
    expect(filteredLines).toBe(3);
    expect(errors).toHaveLength(1);
    expect(errors[0]?.message).toContain('FATAL EXCEPTION');
    expect(errors[0]?.stack).toContain('CheckoutViewModel.kt:219');
    expect(errors[0]?.stack).toContain('NullPointerException');
  });
});
