// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TimelineView } from '../components/TimelineView.js';
import type { TimelineItem } from '../timeline.js';

afterEach(cleanup);

const items: TimelineItem[] = [
  { id: 's1', kind: 'step', time: '14:20:03', text: 'Kupon girildi', severity: 'normal' },
  { id: 'n1', kind: 'network', time: '14:20:07', text: 'POST /api/cart/coupon', detail: '500 döndü, 412 ms', severity: 'error' },
  { id: 'c1', kind: 'console', time: '14:20:08', text: 'Uyarı: gecikme', severity: 'warn' },
];

describe('TimelineView', () => {
  it('olayları sırayla, saat ve metinle listeler', () => {
    render(<TimelineView items={items} hiddenCount={0} />);
    const list = screen.getByRole('list', { name: 'Olay zaman çizgisi' });
    const rows = within(list).getAllByRole('listitem');
    expect(rows).toHaveLength(3);
    expect(rows[0]).toHaveTextContent('14:20:03');
    expect(rows[0]).toHaveTextContent('Kupon girildi');
    expect(rows[1]).toHaveTextContent('POST /api/cart/coupon');
    expect(rows[1]).toHaveTextContent('500 döndü, 412 ms');
  });

  it('hata ve uyarıyı yalnızca renkle değil metinle de belirtir (ekran okuyucu)', () => {
    render(<TimelineView items={items} hiddenCount={0} />);
    const rows = screen.getAllByRole('listitem');
    expect(rows[1]).toHaveTextContent('Hata:');
    expect(rows[2]).toHaveTextContent('Uyarı:');
    expect(rows[0]).not.toHaveTextContent('Hata:');
    expect(rows[1]).toHaveClass('is-error');
    expect(rows[2]).toHaveClass('is-warn');
  });

  it('gizlenen olay varsa kaç tane olduğunu ve raporda yer aldıklarını söyler', () => {
    render(<TimelineView items={items} hiddenCount={4} />);
    expect(screen.getByText('4 olay daha raporda yer alıyor')).toBeInTheDocument();
  });

  it('onToggleExpand verilince Tümünü göster / Daha az göster düğmesi çalışır (Dalga 8.3)', async () => {
    const onToggle = vi.fn();
    const { rerender } = render(
      <TimelineView items={items} hiddenCount={4} expanded={false} onToggleExpand={onToggle} />,
    );
    const btn = screen.getByRole('button', { name: 'Tümünü göster' });
    expect(btn).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(btn);
    expect(onToggle).toHaveBeenCalledTimes(1);

    rerender(
      <TimelineView items={items} hiddenCount={0} expanded={true} onToggleExpand={onToggle} />,
    );
    const collapseBtn = screen.getByRole('button', { name: 'Daha az göster' });
    expect(collapseBtn).toHaveAttribute('aria-expanded', 'true');
  });

  it('olay yoksa boş durum gösterir', () => {
    render(<TimelineView items={[]} hiddenCount={0} />);
    expect(screen.getByText('Kaydedilen olay yok')).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Olay zaman çizgisi' })).toBeNull();
  });
});
