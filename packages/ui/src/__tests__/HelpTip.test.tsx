// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { HelpTip } from '../components/HelpTip.js';

afterEach(cleanup);

describe('HelpTip — erişilebilir ? ipucu bileşeni (AGENTS.md §4.3)', () => {
  it('tıklayınca açılır, aria-expanded ve aria-controls eşleşir, Escape ile kapanır', async () => {
    render(<HelpTip label="Yerel maskeleme ipucu" text="Hassas veriler bilgisayarında temizlenir." />);
    const btn = screen.getByRole('button', { name: 'Yerel maskeleme ipucu' });
    expect(btn).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('tooltip')).toBeNull();

    await userEvent.click(btn);
    expect(btn).toHaveAttribute('aria-expanded', 'true');
    const tip = screen.getByRole('tooltip');
    expect(tip).toHaveTextContent('Hassas veriler bilgisayarında temizlenir.');
    expect(btn.getAttribute('aria-controls')).toBe(tip.id);

    await userEvent.keyboard('{Escape}');
    expect(btn).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  it('dışarı tıklanınca ipucu kapanır', async () => {
    render(
      <div>
        <HelpTip label="PAT bilgisi" text="PAT yalnızca oturum belleğinde kalır." align="end" />
        <button type="button">Dışarı</button>
      </div>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'PAT bilgisi' }));
    expect(screen.getByRole('tooltip')).toBeVisible();

    fireEvent.pointerDown(screen.getByRole('button', { name: 'Dışarı' }));
    expect(screen.queryByRole('tooltip')).toBeNull();
  });
});
