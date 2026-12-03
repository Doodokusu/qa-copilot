// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BlurModal } from '../components/BlurModal.js';

const IMG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

afterEach(cleanup);

describe('BlurModal — klavye ve odak yönetimi (WCAG 2.1.1, 2.4.3)', () => {
  it('diyalog olarak işaretlenir (role, aria-modal) ve açılışta odak Kapat düğmesine gider', () => {
    render(<BlurModal imageDataUrl={IMG} onClose={() => {}} onSave={() => {}} />);
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(screen.getByRole('button', { name: 'Kapat' })).toHaveFocus();
  });

  it('Escape onClose çağırır', async () => {
    const onClose = vi.fn();
    render(<BlurModal imageDataUrl={IMG} onClose={onClose} onSave={() => {}} />);
    await userEvent.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('odak hapsi: Tab son öğeden ilke, Shift+Tab ilk öğeden sona sarar; odak modal dışına çıkmaz', async () => {
    render(<BlurModal imageDataUrl={IMG} onClose={() => {}} onSave={() => {}} />);
    const dialog = screen.getByRole('dialog');
    const buttons = Array.from(dialog.querySelectorAll<HTMLElement>('button:not([disabled])'));
    expect(buttons.length).toBeGreaterThanOrEqual(2);

    buttons[buttons.length - 1]!.focus();
    await userEvent.tab();
    expect(buttons[0]).toHaveFocus();

    await userEvent.tab({ shift: true });
    expect(buttons[buttons.length - 1]).toHaveFocus();
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
  });

  it('kapanınca odak, modalı açan öğeye geri verilir', () => {
    const opener = document.createElement('button');
    document.body.appendChild(opener);
    opener.focus();
    const { unmount } = render(<BlurModal imageDataUrl={IMG} onClose={() => {}} onSave={() => {}} />);
    expect(opener).not.toHaveFocus();
    unmount();
    expect(opener).toHaveFocus();
    opener.remove();
  });

  it('REGRESYON: üst bileşen yeniden render olup onClose kimliği değişse de odak Kapat düğmesine geri sıçramaz', async () => {
    function Host() {
      const [n, setN] = useState(0);
      return (
        <>
          <button onClick={() => setN((v) => v + 1)}>yeniden-render-{n}</button>
          {/* satır içi onClose: her render'da yeni fonksiyon kimliği (hatanın asıl nedeni) */}
          <BlurModal imageDataUrl={IMG} onClose={() => void n} onSave={() => {}} />
        </>
      );
    }
    render(<Host />);
    const dialog = screen.getByRole('dialog');
    const save = Array.from(dialog.querySelectorAll<HTMLElement>('button:not([disabled])')).find((b) => b.getAttribute('aria-label') !== 'Kapat')!;
    expect(save).toBeDefined();
    save.focus();
    expect(save).toHaveFocus();

    // Üst bileşeni yeniden render ettir (focus-trap dışındaki düğmeyi programatik tıkla; odağı çalmamalı)
    screen.getByText(/yeniden-render-0/).click();
    expect(await screen.findByText(/yeniden-render-1/)).toBeInTheDocument();
    expect(save).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Kapat' })).not.toHaveFocus();
  });
});
