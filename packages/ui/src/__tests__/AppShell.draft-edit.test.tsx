// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FindingReviewSchema } from '@qa-copilot/core';
import { AppShell } from '../AppShell.js';
import { DEFAULT_UI_PREFERENCES, type HostBridge, type UiPreferences } from '../host-bridge.js';
import { createSampleEvidenceBundle } from '../sample-data.js';

/** Adım 3'te biçim sekmeleri ve ton katlanır satırın arkasındadır; kapalıysa açar. */
async function openFormatPanel() {
  const toggle = screen.queryByRole('button', { name: /^Biçim ve yazım tonu/, expanded: false });
  if (toggle) await userEvent.click(toggle);
}

afterEach(cleanup);

const SAMPLE_IMG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const GENERIC_EXPECTED = 'İstek başarılı (2xx) dönmeli';

function makeBridge(prefs: Partial<UiPreferences> = {}) {
  const copyText = vi.fn().mockResolvedValue(true);
  const saved: UiPreferences = { ...DEFAULT_UI_PREFERENCES, ...prefs };
  const bridge: HostBridge = {
    mode: 'web',
    copyText,
    downloadBinary: vi.fn(),
    loadPreferences: () => saved,
    savePreferences: vi.fn(),
  };
  return { bridge, copyText };
}

async function openStep3(bridge: HostBridge, bundle = createSampleEvidenceBundle(SAMPLE_IMG)) {
  render(<AppShell bridge={bridge} initialBundle={bundle} />);
  await userEvent.click(screen.getAllByRole('button', { name: /Bulgu Kaydı/ })[0]!);
  return {
    expected: screen.getByLabelText('Beklenen') as HTMLTextAreaElement,
    actual: screen.getByLabelText('Gerçekleşen') as HTMLTextAreaElement,
  };
}

/** Doğrulama noktaları alanı (örnek vakada otomatik liste boştur; alan yine de görünür ve yazılabilir). */
async function openChecks(): Promise<HTMLTextAreaElement> {
  return screen.getByLabelText('Doğrulanması önerilen noktalar') as HTMLTextAreaElement;
}

async function copiedMarkdown(copyText: ReturnType<typeof vi.fn>): Promise<string> {
  await openFormatPanel();
  await userEvent.click(screen.getByRole('button', { name: 'Markdown' }));
  await userEvent.click(screen.getByRole('button', { name: /Raporu kopyala|Kopyalandı/ }));
  return copyText.mock.calls.at(-1)![0] as string;
}

async function openReproductionEditor() {
  await userEvent.click(screen.getByRole('button', { name: 'Adımları düzenle' }));
  return within(screen.getByRole('dialog', { name: 'Ön koşulları ve adımları düzenle' }));
}

describe('AppShell — ön koşullar ve yeniden üretme adımları', () => {
  it('düzenlenen sırayı korur ve maskeli listeleri hem incelemeye hem rapora yazar', async () => {
    const saveFindingReview = vi.fn().mockResolvedValue(undefined);
    const { bridge, copyText } = makeBridge();
    bridge.saveFindingReview = saveFindingReview;
    const user = userEvent.setup();
    await openStep3(bridge, {
      ...createSampleEvidenceBundle(SAMPLE_IMG),
      userNote: undefined,
      environment: { platform: 'web' },
      networkErrors: [],
      consoleErrors: [],
    });
    const editor = await openReproductionEditor();
    const steps = editor.getByLabelText('Yeniden üretme adımları');
    expect(steps).toHaveFocus();

    const conditions = editor.getByLabelText('Ön koşullar');
    await user.clear(conditions);
    await user.click(conditions);
    await user.paste('Test hesabı tester@example.test ile açık.');
    await user.clear(steps);
    await user.click(steps);
    await user.paste('Sipariş 12345678901 kaydını aç.\nKupon alanını boş bırak.\nÖdemeyi onayla.');
    await user.click(editor.getByRole('button', { name: 'Adımları kaydet' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Adımları düzenle' })).toHaveFocus();

    const expected = ['Sipariş 12345678901 kaydını aç.', 'Kupon alanını boş bırak.', 'Ödemeyi onayla.'];
    expect(within(screen.getByRole('list', { name: 'Yeniden üretme adımları' })).getAllByRole('listitem')
      .map((item) => item.textContent)).toEqual(expected);
    expect(screen.getByRole('region', { name: 'Paylaşılacaklar' })).toHaveTextContent('3 rapor adımı');
    await openFormatPanel();
    await user.click(screen.getByRole('button', { name: 'Kısa' }));
    const markdown = await copiedMarkdown(copyText);
    expect(markdown).toContain('Test hesabı [REDACTED:EMAIL_1] ile açık.');
    expect(markdown).toContain('1 kişisel bilgi paylaşılmadan önce gizlendi.');
    expect(markdown).toContain(expected.map((line, index) => `${index + 1}. ${line}`).join('\n'));
    expect(markdown).not.toContain('tester@example.test');
    const persisted = FindingReviewSchema.parse(saveFindingReview.mock.calls.at(-1)![0]);
    expect(persisted.stepsToReproduce).toEqual(expected);
    expect(persisted.preconditions).toEqual(['Test hesabı [REDACTED:EMAIL_1] ile açık.']);
  });

  it('boş adım listesini reddeder ve vazgeçildiğinde mevcut adımları korur', async () => {
    const { bridge } = makeBridge();
    const user = userEvent.setup();
    await openStep3(bridge);
    const automaticSteps = screen.getByRole('list', { name: 'Yeniden üretme adımları' }).textContent;
    const editor = await openReproductionEditor();
    const steps = editor.getByLabelText('Yeniden üretme adımları');
    await user.clear(steps);
    await user.click(editor.getByRole('button', { name: 'Adımları kaydet' }));
    expect(editor.getByRole('alert')).toHaveTextContent('En az bir adım yaz.');
    expect(steps).toHaveFocus();
    await user.click(editor.getByRole('button', { name: 'Vazgeç' }));
    expect(screen.getByRole('list', { name: 'Yeniden üretme adımları' }).textContent).toBe(automaticSteps);
  });
});

describe('AppShell — Beklenen / Gerçekleşen düzenlenebilir', () => {
  it('zaman çizgisi aynı adresteki ikinci olayın maskelenmiş kanıtını açar', async () => {
    const { bridge } = makeBridge();
    const bundle = createSampleEvidenceBundle();
    bundle.networkErrors.push({
      ...bundle.networkErrors[0]!,
      id: 'second-request',
      timestamp: '14:20:09',
      responseBody: JSON.stringify({ trace: 'TRACE-SECOND', email: 'second@example.test' }),
    });
    render(<AppShell bridge={bridge} initialBundle={bundle} />);
    await userEvent.click(screen.getAllByRole('button', { name: /Bulgu Kaydı/ })[0]!);
    await userEvent.click(screen.getByRole('button', { name: 'Kanıtı göster' }));
    const timeline = screen.getByRole('list', { name: 'Olay zaman çizgisi' });
    const row = within(timeline).getByText('14:20:09').closest('li')!;
    const button = within(row).getByRole('button', { name: /Kanıtı aç/ });
    await userEvent.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(row).toHaveTextContent('TRACE-SECOND');
    expect(row).toHaveTextContent('[REDACTED:');
    expect(row).not.toHaveTextContent('second@example.test');
    expect(row).not.toHaveTextContent('tr-991a');
    await userEvent.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(row).not.toHaveTextContent('TRACE-SECOND');
  });

  it('varsayılan olarak otomatik metinle dolu gelir ve düzenlenebilir alandır', async () => {
    const { bridge } = makeBridge();
    const { expected, actual } = await openStep3(bridge);
    expect(expected.tagName).toBe('TEXTAREA');
    expect(actual.tagName).toBe('TEXTAREA');
    expect(expected.value).toContain(GENERIC_EXPECTED);
    expect(actual.value.length).toBeGreaterThan(10);
  });

  it('testçinin yazdığı metin kopyalanan rapora ve .zip taslağına geçer', async () => {
    const { bridge, copyText } = makeBridge();
    const { expected, actual } = await openStep3(bridge);
    await userEvent.clear(expected);
    await userEvent.type(expected, 'Kupon uygulanmali ve toplam guncellenmeli');
    await userEvent.clear(actual);
    await userEvent.type(actual, 'Sayfa bos kaldi, toplam degismedi');

    const md = await copiedMarkdown(copyText);
    expect(md).toContain('**Beklenen:** Kupon uygulanmali ve toplam guncellenmeli');
    expect(md).toContain('**Gerçekleşen:** Sayfa bos kaldi, toplam degismedi');
    expect(md).not.toContain(GENERIC_EXPECTED);
  });

  it('GÜVENLİK: yazılan kişisel veri/anahtar raporda maskelenir, alanda ham kalır', async () => {
    const { bridge, copyText } = makeBridge();
    const { actual } = await openStep3(bridge);
    await userEvent.clear(actual);
    await userEvent.type(actual, 'Musteri ayse.demir@kurum.example.test ile denedim');

    expect(actual.value).toContain('ayse.demir@kurum.example.test');
    const md = await copiedMarkdown(copyText);
    expect(md).not.toContain('ayse.demir@kurum.example.test');
    expect(md).toContain('[REDACTED:EMAIL');
  });

  it.each(['Bulgu başlığı', 'Beklenen', 'Gerçekleşen'])('%s boşaltılıp bırakıldığında kutu da rapordaki otomatik metne döner', async (label) => {
    const { bridge, copyText } = makeBridge();
    await openStep3(bridge);
    const field = screen.getByLabelText<HTMLInputElement | HTMLTextAreaElement>(label, { exact: true });
    const baseline = field.value;
    await userEvent.clear(field);
    expect(field).toHaveValue('');
    await userEvent.tab();
    expect(field).toHaveValue(baseline);
    const md = await copiedMarkdown(copyText);
    expect(md).toContain(baseline);
  });

  it('yazım tonu değişince elle yazılan metin korunur', async () => {
    const { bridge, copyText } = makeBridge();
    const { expected } = await openStep3(bridge);
    await userEvent.clear(expected);
    await userEvent.type(expected, 'Elle yazilan beklenen');
    await openFormatPanel();
    await userEvent.click(screen.getByRole('button', { name: 'Kısa' }));
    expect((screen.getByLabelText('Beklenen') as HTMLTextAreaElement).value).toBe('Elle yazilan beklenen');
    const md = await copiedMarkdown(copyText);
    expect(md).toContain('**Beklenen:** Elle yazilan beklenen');
  });

  it('AI önerisi düzenlenen alanları korur ve testçi isterse önerilen metne döner', async () => {
    const { bridge, copyText } = makeBridge({ llmProvider: 'ollama' });
    const generateDraft = vi.fn(async () => ({
      draft: {
        title: '[WEB] AI baslik',
        findingCategory: 'functional' as const,
        severity: 'high' as const,
        suspectedLayer: 'backend' as const,
        triageReasoning: 'Sunucu hata dondu.',
        environmentSummary: 'Chrome 131 · macOS 15',
        preconditions: [],
        stepsToReproduce: ['Kuponu uygula'],
        expectedResult: 'AI beklenen metin',
        actualResult: 'AI gerceklesen metin',
        missingInformation: [],
        evidenceRefs: [],
        redactionsApplied: 1,
      },
      providerId: 'ollama' as const,
      usedFallback: false,
      latencyMs: 10,
    }));
    bridge.llm = {
      hasSessionApiKey: vi.fn(async () => false),
      clearSessionApiKey: vi.fn(),
      generateDraft,
      summarizeSession: vi.fn(),
      testConnection: vi.fn(),
    };
    const { expected, actual } = await openStep3(bridge);
    const title = screen.getByLabelText('Bulgu başlığı');
    const category = screen.getByLabelText('Bulgu türü');
    await userEvent.clear(title);
    await userEvent.type(title, 'Ödeme ekranı tepkisiz');
    await userEvent.selectOptions(category, 'ui-ux');
    await userEvent.clear(expected);
    await userEvent.type(expected, 'Sipariş onay ekranı açılır.');
    await userEvent.clear(actual);
    await userEvent.type(actual, 'Yükleme göstergesi dönmeye devam ediyor.');
    const editor = await openReproductionEditor();
    const steps = editor.getByLabelText('Yeniden üretme adımları');
    await userEvent.clear(steps);
    await userEvent.type(steps, 'Sepette ödemeyi onayla.');
    await userEvent.click(editor.getByRole('button', { name: 'Adımları kaydet' }));
    await userEvent.click(screen.getByRole('button', { name: 'AI ile geliştir' }));
    // Testçinin düzenlediği alanlar "değişti" diye sayılmaz: ekranda değişmediler
    const notice = await screen.findByText(/^AI \d+ alanı güncelledi: .+\.$/);
    expect(notice.textContent).not.toMatch(/başlık|bulgu türü|beklenen|gerçekleşen|adımlar/);

    expect(title).toHaveValue('Ödeme ekranı tepkisiz');
    expect(category).toHaveValue('ui-ux');
    expect(expected).toHaveValue('Sipariş onay ekranı açılır.');
    expect(actual).toHaveValue('Yükleme göstergesi dönmeye devam ediyor.');

    await userEvent.click(screen.getByRole('button', { name: 'Beklenen: öneriye dön' }));
    expect(expected).toHaveValue('AI beklenen metin');
    expect(actual).toHaveValue('Yükleme göstergesi dönmeye devam ediyor.');

    const md = await copiedMarkdown(copyText);
    expect(md).toContain('1. Sepette ödemeyi onayla.');
    expect(md).not.toContain('1. Kuponu uygula');
    expect(md).toContain('**Beklenen:** AI beklenen metin');
    expect(md).toContain('**Gerçekleşen:** Yükleme göstergesi dönmeye devam ediyor.');
  });

  it('başlık da kopyalamadan önce maskelenir (ham değer yalnızca alanda kalır)', async () => {
    const { bridge, copyText } = makeBridge();
    await openStep3(bridge);
    const title = screen.getByLabelText('Bulgu başlığı') as HTMLInputElement;
    await userEvent.clear(title);
    await userEvent.type(title, 'Hata mehmet.kaya@kurum.example.test hesabinda');
    expect(title.value).toContain('mehmet.kaya@kurum.example.test');
    const md = await copiedMarkdown(copyText);
    expect(md).not.toContain('mehmet.kaya@kurum.example.test');
  });

  it('P6: Ön değerlendirme ve Doğrulanması önerilen noktalar düzenlenebilir, maskelenir ve boşken de eklenebilir', async () => {
    const { bridge, copyText } = makeBridge();
    await openStep3(bridge);

    const triage = screen.getByLabelText('Ön değerlendirme') as HTMLTextAreaElement;
    const checks = await openChecks();
    expect(triage.tagName).toBe('TEXTAREA');
    expect(checks.tagName).toBe('TEXTAREA');

    await userEvent.clear(triage);
    await userEvent.type(triage, 'Ödeme servisi ayse.test@kurum.example.test için 503 döndü.');
    await userEvent.clear(checks);
    await userEvent.type(checks, 'Başka kuponla dene\nStaging loglarına bak');

    // Ham e-posta yalnızca kutuda kalır, kopyalanan raporda maskelenir
    expect(triage.value).toContain('ayse.test@kurum.example.test');
    let md = await copiedMarkdown(copyText);
    expect(md).toContain('Ödeme servisi [REDACTED:EMAIL');
    expect(md).not.toContain('ayse.test@kurum.example.test');
    expect(md).toContain('Başka kuponla dene');
    expect(md).toContain('Staging loglarına bak');

    // Doğrulanması önerilen noktalar boşaltılırsa çıktıdan tamamen düşer
    await userEvent.clear(checks);
    md = await copiedMarkdown(copyText);
    expect(md).not.toContain('Doğrulanması Önerilen Noktalar');
  });

  it('K2: doğrulama noktalarına yapıştırılan çok satırlı özel anahtar bütün olarak maskelenir (satır satır kaçmaz)', async () => {
    const { bridge, copyText } = makeBridge();
    await openStep3(bridge);
    const checks = await openChecks();
    // gitleaks: anahtar bloğu çalışma anında parçalardan kurulur
    const body = ['MIIEvQIBADANBgkqhkiG9w0BAQEFAASCBKcwggSjAgEAAoIBAQC7', 'Vx9k2pQwErTyUiOpAsDfGhJkLzXcVbNm1234567890abcdefghij'];
    const pem = [['-----BEGIN', 'PRIVATE KEY-----'].join(' '), ...body, ['-----END', 'PRIVATE KEY-----'].join(' ')].join('\n');
    await userEvent.clear(checks);
    await userEvent.click(checks);
    await userEvent.paste(`Sunucu anahtarını kontrol et\n${pem}`);

    const md = await copiedMarkdown(copyText);
    expect(md).toContain('Sunucu anahtarını kontrol et');
    expect(md).toContain('[REDACTED:PRIVATE_KEY');
    for (const line of body) expect(md).not.toContain(line);
    expect(md).not.toContain('PRIVATE KEY-----');
  });

  it('K2 negatif: masum çok satırlı doğrulama listesi maskelenmeden, satır satır madde olarak kalır', async () => {
    const { bridge, copyText } = makeBridge();
    await openStep3(bridge);
    const checks = await openChecks();
    await userEvent.clear(checks);
    await userEvent.click(checks);
    await userEvent.paste('Sipariş 12345678901 için tekrar dene\nKupon alanını boş bırak');

    const md = await copiedMarkdown(copyText);
    expect(md).toContain('Sipariş 12345678901 için tekrar dene');
    expect(md).toContain('Kupon alanını boş bırak');
    // 11 haneli sipariş no TCKN sanılmaz; satırlar ayrı madde olarak kalır
    expect(md).not.toContain('Sipariş [REDACTED');
    expect(md).not.toMatch(/tekrar dene Kupon/);
  });

  it('O4: ön değerlendirme boşaltılıp bırakılınca kutu da rapordaki otomatik metne döner (görünen = giden)', async () => {
    const { bridge } = makeBridge();
    await openStep3(bridge);
    const triage = screen.getByLabelText('Ön değerlendirme') as HTMLTextAreaElement;
    const automatic = triage.value;
    expect(automatic.length).toBeGreaterThan(0);
    await userEvent.clear(triage);
    expect(triage.value).toBe('');
    await userEvent.tab();
    expect((screen.getByLabelText('Ön değerlendirme') as HTMLTextAreaElement).value).toBe(automatic);
  });
});

describe('AppShell — önem ve olası kaynak görünür ve değiştirilebilir (pilot sonrası tarama)', () => {
  it('kanıttan tahmin edilen değerler Adım 3’te görünür; değiştirilen değer rapora gider', async () => {
    const { bridge, copyText } = makeBridge();
    await openStep3(bridge);
    const severity = screen.getByLabelText('Önem') as HTMLSelectElement;
    const layer = screen.getByLabelText('Olası kaynak') as HTMLSelectElement;
    // Örnek vaka HTTP 500 → Yüksek / Sunucu veya API (tahmin, kullanıcıya açık)
    expect(severity).toHaveDisplayValue('Yüksek');
    expect(layer).toHaveDisplayValue('Sunucu veya API');

    await userEvent.selectOptions(severity, 'low');
    await userEvent.selectOptions(layer, 'frontend');
    expect(severity).toHaveDisplayValue('Düşük');
    expect(layer).toHaveDisplayValue('Arayüz (tarayıcıda çalışan kod)');
    const md = await copiedMarkdown(copyText);
    // Kopyalanan rapor ekrandaki sözcükleri kullanır (S1–S4, "triyaj", "Frontend" yok)
    expect(md).toContain('- **Önem:** Düşük');
    expect(md).not.toContain('Yüksek');
    expect(md).toContain('- **Olası kaynak:** Arayüz (tarayıcıda çalışan kod) — ');
  });

  it('seçim kaydedilen incelemeye (şema geçerli) yazılır', async () => {
    const saveFindingReview = vi.fn().mockResolvedValue(undefined);
    const { bridge } = makeBridge();
    bridge.saveFindingReview = saveFindingReview;
    await openStep3(bridge);
    await userEvent.selectOptions(screen.getByLabelText('Önem'), 'critical');
    await userEvent.selectOptions(screen.getByLabelText('Olası kaynak'), 'data');
    await vi.waitFor(() =>
      expect(saveFindingReview).toHaveBeenLastCalledWith(
        expect.objectContaining({ severity: 'critical', suspectedLayer: 'data' }),
      ),
    );
    expect(FindingReviewSchema.safeParse(saveFindingReview.mock.calls.at(-1)![0]).success).toBe(true);
  });
});
