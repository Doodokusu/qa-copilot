import { describe, expect, it } from 'vitest';
import {
  FindingReportSchema,
  formatJiraCloudAdf,
  formatJiraCloudMarkdown,
  formatJiraWikiMarkup,
  splitEnvironmentSummary,
  type FindingReport,
} from '../index.js';

function draft(overrides: Partial<FindingReport> = {}): FindingReport {
  return FindingReportSchema.parse({
    title: '[WEB] Ödeme sayfasında HTTP 500 hatası',
    findingCategory: 'functional',
    severity: 'high',
    suspectedLayer: 'backend',
    triageReasoning: 'POST /api/pay isteği HTTP 500 döndü.',
    environmentSummary: 'Chrome 131 · macOS 15 · 1440×900 · https://staging.example.test:8443/odeme?adim=2',
    preconditions: [],
    stepsToReproduce: ['Sepete git.', 'Ödeme butonuna tıkla.'],
    expectedResult: 'Ödeme onay ekranı açılmalıdır.',
    actualResult: 'HTTP 500 hatası döndü.',
    missingInformation: [],
    evidenceRefs: [],
    redactionsApplied: 2,
    ...overrides,
  });
}

describe('splitEnvironmentSummary — ortamın kök adresi (base URL) ayrı verilir', () => {
  it('adresli ortamda kök adres, sayfa ve tarayıcı/cihaz bilgisi ayrılır', () => {
    expect(splitEnvironmentSummary('Chrome 131 · macOS 15 · 1440×900 · https://staging.example.test:8443/odeme?adim=2')).toEqual({
      baseUrl: 'https://staging.example.test:8443',
      pageUrl: 'https://staging.example.test:8443/odeme?adim=2',
      details: 'Chrome 131 · macOS 15 · 1440×900',
    });
  });

  it('kök sayfada sayfa adresi tekrar edilmez', () => {
    expect(splitEnvironmentSummary('Chrome 131 · http://localhost:5173/')).toEqual({
      baseUrl: 'http://localhost:5173',
      details: 'Chrome 131',
    });
  });

  it('negatif: adres yoksa (mobil/API) yalnızca cihaz bilgisi; kimlik bilgili adresten kök adres üretilmez', () => {
    expect(splitEnvironmentSummary('Pixel 8 · Android 14 · App 3.2.0')).toEqual({ details: 'Pixel 8 · Android 14 · App 3.2.0' });
    const withCreds = splitEnvironmentSummary('Chrome · https://kullanici:sifre@example.test/a');
    expect(withCreds.baseUrl).toBeUndefined();
  });
});

describe('Jira açıklama düzeni (Wiki, Cloud Markdown, ADF)', () => {
  it('Wiki: tablo yok; ortam ve ön değerlendirme açıklamanın en altında, kök adres yazılı', () => {
    const wiki = formatJiraWikiMarkup(draft());
    expect(wiki).not.toMatch(/^\|/m);
    const order = ['h3. Tekrarlama adımları', 'h3. Beklenen sonuç', 'h3. Gerçekleşen sonuç', '----', 'h3. Ortam', 'h3. Ön değerlendirme'];
    const positions = order.map((h) => wiki.indexOf(h));
    expect(positions.every((p) => p >= 0), positions.join(',')).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
    expect(wiki).toContain('* *Ortam adresi:* https://staging.example.test:8443');
    expect(wiki).toContain('* *Sayfa:* https://staging.example.test:8443/odeme?adim=2');
    expect(wiki).toContain('* *Tarayıcı ve cihaz:* Chrome 131 · macOS 15 · 1440×900');
    expect(wiki).toContain('* *Olası kaynak:* Sunucu veya API');
    expect(wiki).toContain('_Gizlilik: 2 kişisel bilgi paylaşılmadan önce gizlendi._');
  });

  it('anlaşılır dil: kısaltma ve teknik terim yok (S1–S4, PII, triyaj, Frontend/Backend, REDACT etiketi başlığı)', () => {
    for (const layer of ['frontend', 'backend', 'mobile', 'data', 'unknown'] as const) {
      const outputs = [
        formatJiraWikiMarkup(draft({ suspectedLayer: layer })),
        formatJiraCloudMarkdown(draft({ suspectedLayer: layer })),
        JSON.stringify(formatJiraCloudAdf(draft({ suspectedLayer: layer }))),
      ];
      for (const out of outputs) {
        expect(out).not.toMatch(/\(S[1-4]\)|PII|[Tt]riyaj|Frontend|Backend|Şüpheli Katman|Alan\|\|Değer/);
      }
    }
  });

  it('Cloud Markdown ve ADF aynı sırayı izler; adres yoksa Ortam yalnızca cihazı yazar', () => {
    const md = formatJiraCloudMarkdown(draft({ environmentSummary: 'Pixel 8 · Android 14' }));
    expect(md.indexOf('### Ortam')).toBeGreaterThan(md.indexOf('### Gerçekleşen sonuç'));
    expect(md).toContain('- **Tarayıcı ve cihaz:** Pixel 8 · Android 14');
    expect(md).not.toContain('Ortam adresi');

    const adf = formatJiraCloudAdf(draft());
    const headings = adf.content.filter((n) => n.type === 'heading').map((n) => n.content[0]?.text);
    expect(headings.slice(-2)).toEqual(['Ortam', 'Ön değerlendirme']);
    expect(JSON.stringify(adf)).toContain('https://staging.example.test:8443');
  });

  it('negatif: kişisel veri gizlenmediyse gizlilik satırı sayı uydurmaz', () => {
    expect(formatJiraWikiMarkup(draft({ redactionsApplied: 0 }))).toContain(
      '_Gizlilik: Paylaşılan metinde gizlenecek kişisel bilgi bulunmadı._',
    );
  });
});
