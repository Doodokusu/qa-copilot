// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest';
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { LiveSessionPanel } from '../components/LiveSessionPanel.js';
import type { LiveSessionSnapshot } from '../host-bridge.js';
import { TRACE_MAX_PER_KIND, TRACE_MAX_TICKS } from '../trace-ticks.js';

afterEach(cleanup);

const base: LiveSessionSnapshot = {
  recording: true,
  tabTitle: 'Mağaza',
  tabUrl: 'https://shop.test/odeme',
  stepsCount: 3,
  errorsCount: 1,
  noiseFilteredCount: 12,
  screenshotsCount: 0,
  startedAt: '2026-12-04T10:00:00.000Z',
};

function mount(session: LiveSessionSnapshot = base) {
  const noop = () => undefined;
  const ui = (s: LiveSessionSnapshot) => (
    <LiveSessionPanel session={s} capturing={false} onCapture={noop} onStop={noop} />
  );
  const view = render(ui(session));
  return { ...view, update: (over: Partial<LiveSessionSnapshot>) => view.rerender(ui({ ...session, ...over })) };
}

const strip = (c: HTMLElement) => c.querySelector('.qc-trace') as HTMLElement;
const ticks = (c: HTMLElement, kind?: string) =>
  [...c.querySelectorAll(kind ? `.qc-trace-tick.is-${kind}` : '.qc-trace-tick')];
const counter = (c: HTMLElement, i: number) => c.querySelectorAll('.qc-live-stats b')[i] as HTMLElement;

describe('İz şeridi (Dalga B): sayaç farkından canlanan, sessiz bir çizgi', () => {
  it('açılışta boş bir hat: mevcut sayaçlar geriye dönük tık üretmez', () => {
    const { container } = mount();
    expect(strip(container)).toBeInTheDocument();
    expect(ticks(container)).toHaveLength(0);
  });

  it('şerit ekran okuyucuya kapalıdır ve canlı bölge / anons eklemez', () => {
    const { container, update } = mount();
    update({ stepsCount: 4 });
    expect(strip(container)).toHaveAttribute('aria-hidden', 'true');
    expect(strip(container).querySelector('[role], [aria-live]')).toBeNull();
    expect(container.querySelectorAll('[aria-live]')).toHaveLength(0);
  });

  it('adım → step, hata → error, süzülen gürültü → noise tıkı', () => {
    const { container, update } = mount();
    update({ stepsCount: 4 });
    expect(ticks(container, 'step')).toHaveLength(1);
    update({ stepsCount: 4, errorsCount: 2 });
    expect(ticks(container, 'error')).toHaveLength(1);
    update({ stepsCount: 4, errorsCount: 2, noiseFilteredCount: 13 });
    expect(ticks(container, 'noise')).toHaveLength(1);
    expect(ticks(container)).toHaveLength(3);
  });

  it('sayaçlar değişmeden yeniden render (ör. süre sayacı) tık eklemez', () => {
    const { container, update } = mount();
    update({ stepsCount: 4 });
    update({ stepsCount: 4 });
    update({ stepsCount: 4, tabTitle: 'Başka başlık' });
    expect(ticks(container)).toHaveLength(1);
  });

  it('olay patlaması sınırlıdır: tür başına en çok 3 tık, şerit en çok 24 tıkta kalır', () => {
    const { container, update } = mount();
    update({ stepsCount: 500 });
    expect(ticks(container, 'step')).toHaveLength(TRACE_MAX_PER_KIND);
    for (let i = 1; i <= 20; i++) update({ stepsCount: 500 + i * 100 });
    expect(ticks(container).length).toBeLessThanOrEqual(TRACE_MAX_TICKS);
    expect(ticks(container).length).toBe(TRACE_MAX_TICKS);
  });

  it('yeni kayıt oturumu (startedAt değişti) şeridi temizler', () => {
    const { container, update } = mount();
    update({ stepsCount: 4 });
    expect(ticks(container)).toHaveLength(1);
    update({ stepsCount: 0, errorsCount: 0, noiseFilteredCount: 0, startedAt: '2026-12-04T11:00:00.000Z' });
    expect(ticks(container)).toHaveLength(0);
  });
});

describe('Sayaç tıkı (Dalga B): değer değişince rakam bir kez oturur', () => {
  it('ilk render ve ilgisiz yeniden render tık oynatmaz', () => {
    const { container, update } = mount();
    expect(container.querySelectorAll('.qc-bump')).toHaveLength(0);
    update({ tabTitle: 'Başka' });
    expect(container.querySelectorAll('.qc-bump')).toHaveLength(0);
  });

  it('yalnızca değişen sayaç tık alır; öteki sayaçlar sakin kalır', () => {
    const { container, update } = mount();
    update({ stepsCount: 4 });
    expect(counter(container, 0)).toHaveClass('qc-bump');
    expect(counter(container, 1)).not.toHaveClass('qc-bump');
    expect(counter(container, 2)).not.toHaveClass('qc-bump');
  });

  it('her yeni değerde animasyon yeniden oynar (öğe yenilenir), aynı değerde tekrarlanmaz', () => {
    const { container, update } = mount();
    update({ stepsCount: 4 });
    const first = counter(container, 0);
    update({ stepsCount: 4 });
    expect(counter(container, 0)).toBe(first); // aynı değer: aynı öğe, animasyon tekrarlanmaz
    update({ stepsCount: 5 });
    expect(counter(container, 0)).not.toBe(first); // yeni değer: öğe yenilendi, animasyon yeniden başlar
    expect(counter(container, 0)).toHaveClass('qc-bump');
  });

  it('sayaç değeri ve erişilebilir metni etkilenmez', () => {
    const { container, update } = mount();
    update({ stepsCount: 7 });
    expect(counter(container, 0)).toHaveTextContent('7');
    expect(container.querySelector('.qc-live-stats')).toHaveAttribute('aria-label', 'Kayıt sayaçları');
  });
});
