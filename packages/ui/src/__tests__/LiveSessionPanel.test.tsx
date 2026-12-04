// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LiveSessionPanel } from '../components/LiveSessionPanel.js';
import type { LiveSessionSnapshot } from '../host-bridge.js';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const base: LiveSessionSnapshot = {
  recording: true,
  tabTitle: 'Test Mağazası',
  tabUrl: 'https://shop.test.internal/odeme',
  stepsCount: 3,
  errorsCount: 1,
  noiseFilteredCount: 12,
  startedAt: '2026-12-04T10:00:00.000Z',
};

function setup(
  over: Partial<LiveSessionSnapshot> = {},
  props: { capturing?: boolean; withFocus?: boolean } = {},
) {
  const onCapture = vi.fn();
  const onStop = vi.fn();
  const onFocusTab = vi.fn();
  render(
    <LiveSessionPanel
      session={{ ...base, ...over }}
      capturing={props.capturing ?? false}
      onCapture={onCapture}
      onStop={onStop}
      {...(props.withFocus === false ? {} : { onFocusTab })}
    />,
  );
  return { onCapture, onStop, onFocusTab };
}

describe('LiveSessionPanel — aktif kayıt', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-04T10:00:42.000Z'));
  });

  it('kaydın açık olduğunu, geçen süreyi ve sekmeyi gösterir', () => {
    setup();
    const panel = screen.getByRole('region', { name: 'Canlı kayıt' });
    expect(within(panel).getByText('Kayıt açık')).toBeInTheDocument();
    expect(within(panel).getByText('00:42')).toBeInTheDocument();
    expect(within(panel).getByText('Test Mağazası')).toBeInTheDocument();
    expect(within(panel).getByText('https://shop.test.internal/odeme')).toBeInTheDocument();
  });

  it('süre her saniye ilerler', () => {
    setup();
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(screen.getByText('00:47')).toBeInTheDocument();
  });

  it('sayaçları (adım, hata, elenen) etiketleriyle gösterir', () => {
    setup();
    const stats = screen.getByRole('list', { name: 'Kayıt sayaçları' });
    const items = within(stats).getAllByRole('listitem').map((li) => li.textContent);
    expect(items).toEqual(['3adım', '1hata', '12elenen']);
  });

  it('sekme başlığı yoksa "Aktif Sekme" der', () => {
    const { tabTitle: _omit, ...noTitle } = base;
    void _omit;
    render(
      <LiveSessionPanel session={noTitle} capturing={false} onCapture={() => {}} onStop={() => {}} />,
    );
    expect(screen.getByText('Aktif Sekme')).toBeInTheDocument();
  });

  it('tek birincil eylem var: Bulgu yakala (kısayolu yazar) ve onCapture çağırır', async () => {
    vi.useRealTimers();
    const { onCapture } = setup();
    const primaries = screen
      .getAllByRole('button')
      .filter((b) => b.className.includes('qc-btn-primary'));
    expect(primaries).toHaveLength(1);
    expect(primaries[0]).toHaveTextContent('Bulgu yakala');
    expect(primaries[0]).toHaveTextContent('Alt+Shift+B');
    await userEvent.click(primaries[0]!);
    expect(onCapture).toHaveBeenCalledTimes(1);
  });

  it('yakalama sürerken birincil düğme devre dışı ve "Yakalanıyor…" der', () => {
    setup({}, { capturing: true });
    const btn = screen.getByRole('button', { name: /Yakalanıyor/ });
    expect(btn).toBeDisabled();
  });

  it('Kaydı Durdur onStop çağırır', async () => {
    vi.useRealTimers();
    const { onStop } = setup();
    await userEvent.click(screen.getByRole('button', { name: 'Kaydı Durdur' }));
    expect(onStop).toHaveBeenCalledTimes(1);
  });

  it('yakalama kısıtlıysa yönlendirmeyi role=status ile gösterir; yoksa göstermez', () => {
    setup({ captureLimited: 'restricted-page' });
    expect(screen.getByRole('status')).toBeInTheDocument();
    expect(screen.getByText('Bu sayfada yakalama yapılamaz; başka sekme dene.')).toBeInTheDocument();
    cleanup();
    setup();
    expect(screen.queryByText(/yakalama yapılamaz/)).toBeNull();
  });

  it('ekran görüntüsü sorununu da yönlendirme olarak gösterir', () => {
    setup({ screenshotIssue: 'background-tab' });
    expect(screen.getByText('Ekran görüntüsü alınamadı; sekme arka planda.')).toBeInTheDocument();
  });

  it('gizlilik güvencesini yazar', () => {
    setup();
    expect(screen.getByText(/Şifre, kart ve kod alanlarının değeri hiç okunmaz/)).toBeInTheDocument();
  });

  it('kayıtlı sekme arka plandaysa tek satır ipucu ve "Sekmeye dön" eylemi gösterir', async () => {
    vi.useRealTimers();
    const { onFocusTab } = setup({ tabContext: 'background' });
    expect(screen.getByText('Kayıtlı sekme arka planda.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Sekmeye dön' }));
    expect(onFocusTab).toHaveBeenCalledTimes(1);
  });

  it('arka plan ipucu eski sınır ipucunu YIĞMAZ: yalnızca tek yönlendirme görünür', () => {
    setup({ tabContext: 'background', captureLimited: 'restricted-page', screenshotIssue: 'capture-failed' });
    expect(screen.getAllByRole('status')).toHaveLength(1);
    expect(screen.getByText('Kayıtlı sekme arka planda.')).toBeInTheDocument();
    expect(screen.queryByText(/yakalama yapılamaz/)).toBeNull();
  });

  it('sekme aktifse ya da bağlam yoksa arka plan ipucu ve eylemi görünmez', () => {
    setup({ tabContext: 'active' });
    expect(screen.queryByRole('button', { name: 'Sekmeye dön' })).toBeNull();
    cleanup();
    setup();
    expect(screen.queryByText('Kayıtlı sekme arka planda.')).toBeNull();
  });

  it('eylem verilmediyse "Sekmeye dön" düğmesi çizilmez ama ipucu kalır', () => {
    setup({ tabContext: 'background' }, { withFocus: false });
    expect(screen.getByText('Kayıtlı sekme arka planda.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Sekmeye dön' })).toBeNull();
  });

  it('kısayol etiketi platforma uyar (Mac: ⌥⇧B)', () => {
    vi.useRealTimers();
    vi.stubGlobal('navigator', { platform: 'MacIntel', userAgent: '' });
    setup();
    expect(screen.getByRole('button', { name: /Bulgu yakala/ })).toHaveTextContent('⌥⇧B');
    vi.unstubAllGlobals();
  });
});
