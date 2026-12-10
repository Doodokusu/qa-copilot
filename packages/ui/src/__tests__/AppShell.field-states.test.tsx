// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppShell } from '../AppShell.js';
import { DEFAULT_UI_PREFERENCES, type HostBridge, type UiPreferences } from '../host-bridge.js';
import { createSampleEvidenceBundle } from '../sample-data.js';

afterEach(cleanup);

function makeBridge(prefs: Partial<UiPreferences> = {}) {
  const bridge: HostBridge = {
    mode: 'web',
    copyText: vi.fn().mockResolvedValue(true),
    downloadBinary: vi.fn(),
    loadPreferences: () => ({ ...DEFAULT_UI_PREFERENCES, ...prefs }),
    savePreferences: vi.fn(),
  };
  return bridge;
}

async function openStep3(bridge: HostBridge) {
  render(<AppShell bridge={bridge} initialBundle={createSampleEvidenceBundle()} />);
  await userEvent.click(screen.getAllByRole('button', { name: /Bulgu Kaydı/ })[0]!);
}

const field = (label: string) => screen.getByLabelText(label) as HTMLInputElement | HTMLTextAreaElement;
/** Alanın meta bölgesi: aria-describedby ile bağlı, ekran okuyucuya alanla birlikte okunur. */
const meta = (label: string) => {
  const id = field(label).getAttribute('aria-describedby');
  expect(id, `${label} aria-describedby`).toBeTruthy();
  return document.getElementById(id!.split(' ')[0]!) as HTMLElement;
};
const setValue = (label: string, value: string) => fireEvent.change(field(label), { target: { value } });

const FIELDS = ['Bulgu başlığı', 'Beklenen', 'Gerçekleşen', 'Ön değerlendirme', 'Doğrulanması önerilen noktalar'] as const;
/** Örnek vakada doğrulama noktası yoktur; boş alan kaynak söylemez (özetteki "Henüz nokta eklenmedi" ile çelişmesin). */
const FILLED = FIELDS.filter((f) => f !== 'Doğrulanması önerilen noktalar');

describe('Alan durumları (Dalga D): kaynak rozeti', () => {
  it('dokunulmamış her alan kanıttan dolduğunu söyler ve kutusunda iz çizgisi taşır (rozet değil)', async () => {
    await openStep3(makeBridge());
    expect(meta('Doğrulanması önerilen noktalar').querySelector('.qc-source')).toBeNull();
    for (const f of FILLED) {
      expect(meta(f), f).toHaveTextContent('Kanıttan dolduruldu');
      expect(meta(f).querySelector('.qc-pill'), `${f} rozet yok`).toBeNull();
    }
    for (const f of ['Bulgu başlığı', 'Beklenen', 'Gerçekleşen', 'Ön değerlendirme'] as const) {
      expect(field(f), f).toHaveClass('is-prefilled');
    }
  });

  it('düzenlenen alanın iz çizgisi kalkar; otomatik metne dönünce geri gelir', async () => {
    await openStep3(makeBridge());
    setValue('Beklenen', 'Elle yazilan');
    expect(field('Beklenen')).not.toHaveClass('is-prefilled');
    expect(field('Gerçekleşen')).toHaveClass('is-prefilled');
    await userEvent.click(within(meta('Beklenen')).getByRole('button', { name: /otomatik metne dön/i }));
    expect(field('Beklenen')).toHaveClass('is-prefilled');
  });

  it('yalnızca düzenlenen alan "düzenlendi" olur; diğerleri otomatik kalır', async () => {
    await openStep3(makeBridge());
    setValue('Beklenen', 'Kupon uygulanmali');
    expect(meta('Beklenen')).toHaveTextContent('Düzenlendi');
    expect(meta('Beklenen')).not.toHaveTextContent('Kanıttan dolduruldu');
    expect(meta('Gerçekleşen')).toHaveTextContent('Kanıttan dolduruldu');
    expect(meta('Bulgu başlığı')).toHaveTextContent('Kanıttan dolduruldu');
  });

  it('"Otomatik metne dön" ham değeri ve rozeti geri getirir', async () => {
    await openStep3(makeBridge());
    const original = field('Beklenen').value;
    setValue('Beklenen', 'Elle yazilan');
    await userEvent.click(within(meta('Beklenen')).getByRole('button', { name: /Beklenen.*otomatik metne dön/i }));
    expect(field('Beklenen').value).toBe(original);
    expect(meta('Beklenen')).toHaveTextContent('Kanıttan dolduruldu');
    expect(within(meta('Beklenen')).queryByRole('button')).toBeNull(); // dokunulmamışta sıfırlanacak bir şey yok
  });

  it('AI önerisi gelince dokunulmamış alanlar AI kaynağını söyler (değiştirdiyse "AI güncelledi"); düzenlenince "düzenlendi", dönünce yine AI', async () => {
    const bridge = makeBridge({ llmProvider: 'ollama' });
    bridge.llm = {
      hasSessionApiKey: vi.fn(async () => false),
      clearSessionApiKey: vi.fn(),
      generateDraft: vi.fn(async () => ({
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
      })),
      summarizeSession: vi.fn(),
      testConnection: vi.fn(),
    };
    await openStep3(bridge);
    await userEvent.click(screen.getByRole('button', { name: 'AI ile geliştir' }));
    await waitFor(() => expect(field('Beklenen').value).toBe('AI beklenen metin'));
    for (const f of FILLED) expect(meta(f), f).toHaveTextContent(/AI (önerisi|güncelledi)/);
    expect(meta('Gerçekleşen')).toHaveTextContent('AI güncelledi');

    setValue('Gerçekleşen', 'Benim yazdigim');
    expect(meta('Gerçekleşen')).toHaveTextContent('Düzenlendi');
    await userEvent.click(within(meta('Gerçekleşen')).getByRole('button', { name: /öneriye dön/i }));
    expect(field('Gerçekleşen').value).toBe('AI gerceklesen metin');
    expect(meta('Gerçekleşen')).toHaveTextContent('AI güncelledi');
  });
});

describe('Alan durumları: katlanan bölüm başlığında kaynak yalnız simgedir', () => {
  it('metni ekran okuyucu ve ipucu için kalır; görünür metin yoktur', async () => {
    await openStep3(makeBridge());
    const source = meta('Ön değerlendirme').querySelector('.qc-source')!;
    expect(source).toHaveAttribute('title', 'Kanıttan dolduruldu');
    expect(source.querySelector('.qc-sr-only')).toHaveTextContent('Kanıttan dolduruldu');
    // Temel alanda aynı gösterge yazıyla görünür (simgenin anlamı oradan öğrenilir)
    expect(meta('Beklenen').querySelector('.qc-source')).not.toHaveAttribute('title');
    expect(meta('Beklenen').querySelector('.qc-sr-only')).toBeNull();
  });

  it('boş alan yazılınca "Düzenlendi" der; boşken kaynak yoktur', async () => {
    await openStep3(makeBridge());
    await userEvent.click(screen.getByRole('button', { name: /^Doğrulanması önerilen noktalar/ }));
    setValue('Doğrulanması önerilen noktalar', 'Kupon kodu loglanmalı');
    expect(meta('Doğrulanması önerilen noktalar')).toHaveTextContent('Düzenlendi');
  });
});

describe('Alan durumları (Dalga D): maskelendi rozeti', () => {
  it('yazılan kişisel veri rapora maskeli girer: kilit rozeti sayıyı söyler, alan ham kalır', async () => {
    await openStep3(makeBridge());
    setValue('Gerçekleşen', 'Musteri ayse.demir@kurum.example.test ile denedim');
    expect(meta('Gerçekleşen')).toHaveTextContent(/1 veri maskeli girer/);
    expect(field('Gerçekleşen').value).toContain('ayse.demir@kurum.example.test');
    const chip = meta('Gerçekleşen').querySelector('.is-masked') as HTMLElement;
    expect(chip.querySelector('svg')).toHaveAttribute('aria-hidden', 'true'); // simge süs; bilgi metinde
  });

  it('hassas veri yoksa rozet yoktur; otomatik metindeki yer tutucular rozeti tetiklemez', async () => {
    await openStep3(makeBridge());
    for (const f of FIELDS) expect(meta(f).querySelector('.is-masked'), `${f} (otomatik)`).toBeNull();
    setValue('Beklenen', 'Kupon uygulanmali ve toplam guncellenmeli');
    expect(meta('Beklenen').querySelector('.is-masked')).toBeNull();
  });

  it('veri silinince rozet kalkar', async () => {
    await openStep3(makeBridge());
    setValue('Gerçekleşen', 'ayse.demir@kurum.example.test');
    expect(meta('Gerçekleşen').querySelector('.is-masked')).not.toBeNull();
    setValue('Gerçekleşen', 'temiz metin');
    expect(meta('Gerçekleşen').querySelector('.is-masked')).toBeNull();
  });
});

describe('Alan durumları (Dalga D): karakter sınırı', () => {
  it('sınırdan uzakken sayaç görünmez; %90\'da metin + simgeyle belirir; sınırda "ulaştı" der', async () => {
    await openStep3(makeBridge());
    setValue('Gerçekleşen', 'a'.repeat(1799));
    expect(meta('Gerçekleşen').querySelector('.is-limit')).toBeNull();

    setValue('Gerçekleşen', 'a'.repeat(1800));
    const near = meta('Gerçekleşen').querySelector('.is-limit') as HTMLElement;
    expect(near).toHaveTextContent('1.800/2.000');
    expect(near).toHaveTextContent(/sınıra yaklaştın/i);
    expect(near.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    expect(near.querySelector('.qc-tabular')).not.toBeNull();

    setValue('Gerçekleşen', 'a'.repeat(2000));
    expect(meta('Gerçekleşen').querySelector('.is-limit')).toHaveTextContent(/sınıra ulaştı/i);
  });

  it('başlık sınırı 500\'dür', async () => {
    await openStep3(makeBridge());
    setValue('Bulgu başlığı', 'b'.repeat(450));
    expect(meta('Bulgu başlığı').querySelector('.is-limit')).toHaveTextContent('450/500');
  });
});
