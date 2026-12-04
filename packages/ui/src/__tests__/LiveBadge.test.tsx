// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LiveBadge, formatElapsed } from '../components/LiveBadge.js';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('formatElapsed', () => {
  it('dakika:saniye biçimini sıfır dolgulu üretir', () => {
    expect(formatElapsed(0)).toBe('00:00');
    expect(formatElapsed(42_000)).toBe('00:42');
    expect(formatElapsed(61_000)).toBe('01:01');
    expect(formatElapsed(59 * 60_000 + 59_000)).toBe('59:59');
  });
  it('bir saati aşınca saat ekler', () => {
    expect(formatElapsed(3_600_000)).toBe('1:00:00');
    expect(formatElapsed(3_725_000)).toBe('1:02:05');
  });
  it('negatif ve bozuk değerleri 00:00 yapar', () => {
    expect(formatElapsed(-5000)).toBe('00:00');
    expect(formatElapsed(Number.NaN)).toBe('00:00');
  });
});

describe('LiveBadge', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-04T10:00:42.000Z'));
  });

  it('role=status ile "Kayıt açık" ve geçen süreyi gösterir', () => {
    render(<LiveBadge startedAt="2026-12-04T10:00:00.000Z" />);
    const badge = screen.getByRole('status');
    expect(badge).toHaveTextContent('Kayıt açık');
    expect(badge).toHaveTextContent('00:42');
  });

  it('her saniye ilerler', () => {
    render(<LiveBadge startedAt="2026-12-04T10:00:00.000Z" />);
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(screen.getByRole('status')).toHaveTextContent('00:45');
  });

  it('startedAt yoksa ya da geçersizse süre göstermez ama durumu gösterir', () => {
    const { rerender } = render(<LiveBadge />);
    expect(screen.getByRole('status')).toHaveTextContent('Kayıt açık');
    expect(screen.getByRole('status').textContent).not.toMatch(/\d\d:\d\d/);
    rerender(<LiveBadge startedAt="bozuk-tarih" />);
    expect(screen.getByRole('status').textContent).not.toMatch(/\d\d:\d\d/);
  });

  it('kaldırılınca zamanlayıcıyı temizler', () => {
    const { unmount } = render(<LiveBadge startedAt="2026-12-04T10:00:00.000Z" />);
    expect(vi.getTimerCount()).toBe(1);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
