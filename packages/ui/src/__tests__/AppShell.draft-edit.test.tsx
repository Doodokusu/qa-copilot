// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppShell } from '../AppShell.js';
import { DEFAULT_UI_PREFERENCES, type HostBridge, type UiPreferences } from '../host-bridge.js';
import { createSampleEvidenceBundle } from '../sample-data.js';

/** Adım 3'te biçim sekmeleri ve ton katlanır satırın arkasındadır; kapalıysa açar. */
async function openFormatPanel() {
  const toggle = screen.queryByRole('button', { name: 'Biçim ve tonu değiştir' });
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

async function openStep3(bridge: HostBridge) {
  render(<AppShell bridge={bridge} initialBundle={createSampleEvidenceBundle(SAMPLE_IMG)} />);
  await userEvent.click(screen.getAllByRole('button', { name: /Bulgu Kaydı/ })[0]!);
  return {
    expected: screen.getByLabelText('Beklenen') as HTMLTextAreaElement,
    actual: screen.getByLabelText('Gerçekleşen') as HTMLTextAreaElement,
  };
}

async function copiedMarkdown(copyText: ReturnType<typeof vi.fn>): Promise<string> {
  await openFormatPanel();
  await userEvent.click(screen.getByRole('button', { name: 'Markdown' }));
  await userEvent.click(screen.getByRole('button', { name: /Raporu Kopyala/ }));
  return copyText.mock.calls.at(-1)![0] as string;
}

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

  it('alan boşaltılınca rapor otomatik metne döner (boş değer şemayı bozmaz)', async () => {
    const { bridge, copyText } = makeBridge();
    const { expected } = await openStep3(bridge);
    await userEvent.clear(expected);
    expect(expected.value).toBe('');
    const md = await copiedMarkdown(copyText);
    expect(md).toContain(`**Beklenen:** ${GENERIC_EXPECTED}`);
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
      setSessionApiKey: vi.fn(),
      clearSessionApiKey: vi.fn(),
      generateDraft,
      summarizeSession: vi.fn(),
      testConnection: vi.fn(),
    };
    const { expected, actual } = await openStep3(bridge);
    const title = screen.getByLabelText('Bulgu Başlığı');
    const category = screen.getByLabelText('Bulgu Türü');
    await userEvent.clear(title);
    await userEvent.type(title, 'Ödeme ekranı tepkisiz');
    await userEvent.selectOptions(category, 'ui-ux');
    await userEvent.clear(expected);
    await userEvent.type(expected, 'Sipariş onay ekranı açılır.');
    await userEvent.clear(actual);
    await userEvent.type(actual, 'Yükleme göstergesi dönmeye devam ediyor.');
    await userEvent.click(screen.getByRole('button', { name: 'AI ile Geliştir' }));
    await screen.findByText('Bulgu taslağı AI ile güncellendi');

    expect(title).toHaveValue('Ödeme ekranı tepkisiz');
    expect(category).toHaveValue('ui-ux');
    expect(expected).toHaveValue('Sipariş onay ekranı açılır.');
    expect(actual).toHaveValue('Yükleme göstergesi dönmeye devam ediyor.');

    await userEvent.click(screen.getByRole('button', { name: 'Beklenen: öneriye dön' }));
    expect(expected).toHaveValue('AI beklenen metin');
    expect(actual).toHaveValue('Yükleme göstergesi dönmeye devam ediyor.');

    const md = await copiedMarkdown(copyText);
    expect(md).toContain('**Beklenen:** AI beklenen metin');
    expect(md).toContain('**Gerçekleşen:** Yükleme göstergesi dönmeye devam ediyor.');
  });

  it('başlık da kopyalamadan önce maskelenir (ham değer yalnızca alanda kalır)', async () => {
    const { bridge, copyText } = makeBridge();
    await openStep3(bridge);
    const title = screen.getByLabelText('Bulgu Başlığı') as HTMLInputElement;
    await userEvent.clear(title);
    await userEvent.type(title, 'Hata mehmet.kaya@kurum.example.test hesabinda');
    expect(title.value).toContain('mehmet.kaya@kurum.example.test');
    const md = await copiedMarkdown(copyText);
    expect(md).not.toContain('mehmet.kaya@kurum.example.test');
  });
});
