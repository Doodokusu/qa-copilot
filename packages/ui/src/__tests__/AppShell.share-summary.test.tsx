// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { EvidenceBundle } from '@qa-copilot/core';
import { AppShell } from '../AppShell.js';
import { DEFAULT_UI_PREFERENCES, type HostBridge } from '../host-bridge.js';
import { reviewScopeKey } from '../review-scope.js';
import { createSampleEvidenceBundle } from '../sample-data.js';

/** Adım 3'te biçim sekmeleri ve ton katlanır satırın arkasındadır; kapalıysa açar. */
async function openFormatPanel() {
  const toggle = screen.queryByRole('button', { name: /^Biçim ve yazım tonu/, expanded: false });
  if (toggle) await userEvent.click(toggle);
}

afterEach(cleanup);

const IMG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

function makeBridge(extra: Partial<HostBridge> = {}): HostBridge {
  return {
    mode: 'web',
    copyText: vi.fn().mockResolvedValue(true),
    downloadBinary: vi.fn(),
    loadPreferences: () => DEFAULT_UI_PREFERENCES,
    savePreferences: vi.fn(),
    ...extra,
  };
}

const nav = () => screen.getByRole('navigation', { name: 'Bulgu kaydı adımları' });
const stepBtn = (name: RegExp) => within(nav()).getByRole('button', { name });
const summary = () => screen.getByRole('region', { name: 'Paylaşılacaklar' });
/** Gidecek kategorilerin çipleri (liste öğeleri). */
const chips = () => within(summary()).getAllByRole('listitem').map((li) => li.textContent);

async function reviewThenReport() {
  await userEvent.click(stepBtn(/Kontrol Et/));
  await userEvent.click(screen.getByRole('button', { name: /Bulgu kaydını hazırla/ }));
}

function withShot(blurred: number): EvidenceBundle {
  const b = createSampleEvidenceBundle(IMG);
  b.files = b.files.map((f) => (f.kind === 'screenshot' ? { ...f, blurredAreasCount: blurred } : f));
  return b;
}

describe('Paylaşılacaklar özeti (T4): gerçekten gidecek olanı gösterir', () => {
  it('Adım 3\'te, gönderilecek paketle aynı sayıları listeler (adres, hatalar, adımlar)', async () => {
    const bundle = createSampleEvidenceBundle();
    render(<AppShell bridge={makeBridge()} initialBundle={bundle} />);
    await reviewThenReport();

    expect(chips()).toContain(`${bundle.networkErrors.length} ağ, ${bundle.consoleErrors.length} konsol hatası`);
    expect(chips()).toContain(`${bundle.steps.length} adım`);
    // Sayfa adresi taslağa her zaman girer; kullanıcı görmeden gitmesin (sorgu parametreleri maskeli)
    expect(summary()).toHaveTextContent('Sayfa adresi: https://shop.test.internal/checkout');
  });

  it('özet Adım 1 ve 2\'de yoktur (yalnızca paylaşım öncesi, Adım 3\'te)', async () => {
    render(<AppShell bridge={makeBridge()} initialBundle={createSampleEvidenceBundle()} />);
    expect(screen.queryByRole('region', { name: 'Paylaşılacaklar' })).toBeNull();
    await userEvent.click(stepBtn(/Kontrol Et/));
    expect(screen.queryByRole('region', { name: 'Paylaşılacaklar' })).toBeNull();
  });

  it('seçimi kaldırılan kategori "dahil değil" der ve çıktıda gerçekten yoktur', async () => {
    const copyText = vi.fn().mockResolvedValue(true);
    render(<AppShell bridge={makeBridge({ copyText })} initialBundle={createSampleEvidenceBundle()} />);
    await userEvent.click(screen.getByRole('checkbox', { name: /Kullanıcı adımları/ }));
    await reviewThenReport();

    expect(chips()).toContain('Adımlar dahil değil');
    expect(chips()).not.toContain('Hatalar dahil değil');
    await openFormatPanel();
    await userEvent.click(screen.getByRole('button', { name: 'Markdown' }));
    await userEvent.click(screen.getByRole('button', { name: /Raporu kopyala/ }));
    const md = copyText.mock.calls.at(-1)![0] as string;
    expect(md).not.toContain('Kupon alanına');
    expect(md).not.toContain('"Kuponu Uygula" butonuna');
  });

  it('görsel satırı yanlış güvence vermez: alan gizlenmediyse bunu söyler, gizlendiyse sayar', async () => {
    render(<AppShell bridge={makeBridge()} initialBundle={withShot(0)} />);
    await reviewThenReport();
    expect(chips()).toContain('1 görsel');
    expect(summary()).toHaveTextContent('Görselde alan gizlenmedi.');
    expect(summary()).not.toHaveTextContent('alan gizlendi');
    cleanup();

    render(<AppShell bridge={makeBridge()} initialBundle={withShot(2)} />);
    await reviewThenReport();
    expect(summary()).toHaveTextContent('Görselde 2 alan gizlendi.');
  });

  it('hiç görsel yoksa "Görsel yok" der', async () => {
    render(<AppShell bridge={makeBridge()} initialBundle={createSampleEvidenceBundle()} />);
    await reviewThenReport();
    expect(chips()).toContain('Görsel yok');
    // Görsel yoksa görsel gizliliği satırı da yoktur (söylenecek bir şey yok)
    expect(summary()).not.toHaveTextContent('Görselde');
  });

  it('tek "Değiştir" kapsamı seçtiğin Adım 1\'e götürür', async () => {
    render(<AppShell bridge={makeBridge()} initialBundle={createSampleEvidenceBundle()} />);
    await reviewThenReport();
    await userEvent.click(within(summary()).getByRole('button', { name: 'Paylaşılacakları değiştir' }));
    expect(stepBtn(/Yakala/)).toHaveAttribute('aria-current', 'step');
  });

  it('gizlilik kontrolü satırı yalnızca kontrol yapıldıysa görünür; yapılmadığını Adım 3 uyarısı bir kez söyler', async () => {
    render(<AppShell bridge={makeBridge()} initialBundle={createSampleEvidenceBundle()} />);
    await userEvent.click(stepBtn(/Bulgu Kaydı/)); // Adım 2 atlandı
    expect(summary()).not.toHaveTextContent('Gizlilik kontrolü');

    await userEvent.click(stepBtn(/Kontrol Et/));
    await userEvent.click(screen.getByRole('button', { name: /Bulgu kaydını hazırla/ }));
    expect(summary()).toHaveTextContent('Gizlilik kontrolü yapıldı.');

    await userEvent.click(stepBtn(/Yakala/));
    await userEvent.click(screen.getByRole('checkbox', { name: /Kullanıcı adımları/ }));
    await userEvent.click(stepBtn(/Bulgu Kaydı/));
    expect(summary()).not.toHaveTextContent('Gizlilik kontrolü');
  });
});

describe('Mühür anı (T4): rapor kontrol edilmiş kapsamla hazır olunca bir kez oturur', () => {
  const seal = (c: HTMLElement) => c.querySelector('.qc-seal') as HTMLElement | null;
  const sealEnd = (c: HTMLElement) => c.querySelector('.qc-seal-end') as HTMLElement | null;

  it('Adım 2\'den geçip raporu hazırlayınca belirir ve animasyonludur; ekran okuyucuya kapalıdır', async () => {
    const { container } = render(<AppShell bridge={makeBridge()} initialBundle={createSampleEvidenceBundle()} />);
    await reviewThenReport();
    expect(seal(container)).toHaveAttribute('aria-hidden', 'true');
    expect(sealEnd(container)).toHaveClass('is-new');
  });

  it('kontrol atlanırsa mühür yoktur (mühür kontrolsüz rapora güvence vermez)', async () => {
    const { container } = render(<AppShell bridge={makeBridge()} initialBundle={createSampleEvidenceBundle()} />);
    await userEvent.click(stepBtn(/Bulgu Kaydı/));
    expect(seal(container)).toBeNull();
  });

  it('yeniden render, kopyalama biçimi ve kopyalama animasyonu tekrarlamaz (aynı öğe, aynı sınıf)', async () => {
    const { container } = render(<AppShell bridge={makeBridge()} initialBundle={createSampleEvidenceBundle()} />);
    await reviewThenReport();
    const node = sealEnd(container)!;
    await openFormatPanel();
    await userEvent.click(screen.getByRole('button', { name: 'Markdown' }));
    await userEvent.click(screen.getByRole('button', { name: /Raporu kopyala/ }));
    expect(sealEnd(container)).toBe(node);
    expect(sealEnd(container)).toHaveClass('is-new');
  });

  it('aynı kapsamda adımlar arası gidip gelmek mührü yeniden oynatmaz', async () => {
    const { container } = render(<AppShell bridge={makeBridge()} initialBundle={createSampleEvidenceBundle()} />);
    await reviewThenReport();
    await userEvent.click(stepBtn(/Kontrol Et/));
    await userEvent.click(screen.getByRole('button', { name: /Bulgu kaydını hazırla/ }));
    expect(seal(container)).not.toBeNull();
    expect(sealEnd(container)).not.toHaveClass('is-new');
    await userEvent.click(stepBtn(/Yakala/));
    await userEvent.click(stepBtn(/Bulgu Kaydı/));
    expect(sealEnd(container)).not.toHaveClass('is-new');
  });

  it('kapsam değişince mühür kalkar; yeniden kontrolden sonra yeni kapsam için bir kez daha oynar', async () => {
    const { container } = render(<AppShell bridge={makeBridge()} initialBundle={createSampleEvidenceBundle()} />);
    await reviewThenReport();
    await userEvent.click(stepBtn(/Yakala/));
    await userEvent.click(screen.getByRole('checkbox', { name: /Kullanıcı adımları/ }));
    await userEvent.click(stepBtn(/Bulgu Kaydı/));
    expect(seal(container)).toBeNull(); // stale
    await userEvent.click(stepBtn(/Kontrol Et/));
    await userEvent.click(screen.getByRole('button', { name: /Bulgu kaydını hazırla/ }));
    expect(sealEnd(container)).toHaveClass('is-new');
  });

  it('kayıtlı ve kontrol edilmiş bulgu geri yüklenince mühür hareketsiz gelir', async () => {
    const bundle = createSampleEvidenceBundle();
    const { container } = render(
      <AppShell
        bridge={makeBridge({
          loadPendingBundle: async () => ({
            bundle,
            review: {
              bundleId: bundle.id,
              step: 3,
              selected: { screenshot: true, errors: true, steps: true, files: true },
              title: null,
              category: null,
              expected: null,
              actual: null,
              reviewedKey: reviewScopeKey(bundle, { screenshot: true, errors: true, steps: true, files: true }),
            },
          }),
        })}
      />,
    );
    await screen.findByText('Son yakalanan bulgu geri yüklendi');
    expect(seal(container)).not.toBeNull();
    expect(sealEnd(container)).not.toHaveClass('is-new');
  });
});
