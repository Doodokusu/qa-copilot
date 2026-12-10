// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { HelpTip, placeHelpTip } from '../components/HelpTip.js';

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

  it('balon üst katmanda açılır: kart `overflow: hidden` olsa da kırpılmaz', async () => {
    render(<HelpTip label="Token sayısı hakkında" text="Sayılar sağlayıcıdan gelir." />);
    await userEvent.click(screen.getByRole('button', { name: 'Token sayısı hakkında' }));
    expect(screen.getByRole('tooltip')).toHaveAttribute('popover', 'manual');
  });
});

describe('placeHelpTip — balonu ekranın içinde tutar', () => {
  const tip = { width: 260, height: 60 };

  it('320px: sağ kenardaki düğmede balon sola kayar, sağ kenara 8px kalır', () => {
    const anchor = { left: 260, right: 292, top: 400, bottom: 432 };
    const pos = placeHelpTip(anchor, tip, { width: 320, height: 800 }, 'start');
    expect(pos.left).toBe(52);
    expect(pos.left + tip.width).toBeLessThanOrEqual(320 - 8);
    expect(pos.top).toBe(436);
  });

  it('yer varken düğmenin solundan (start) ya da sağından (end) hizalanır', () => {
    const anchor = { left: 100, right: 132, top: 50, bottom: 82 };
    const viewport = { width: 1280, height: 800 };
    expect(placeHelpTip(anchor, tip, viewport, 'start').left).toBe(100);
    expect(placeHelpTip({ ...anchor, left: 900, right: 932 }, tip, viewport, 'end').left).toBe(672);
  });

  it('sol kenardaki düğmede end hizası ekran dışına çıkmaz', () => {
    const pos = placeHelpTip({ left: 4, right: 36, top: 50, bottom: 82 }, tip, { width: 320, height: 800 }, 'end');
    expect(pos.left).toBe(8);
  });

  it('altta yer yoksa düğmenin üstüne açılır; üstte de yoksa altta kalır', () => {
    const viewport = { width: 420, height: 600 };
    expect(placeHelpTip({ left: 20, right: 52, top: 560, bottom: 592 }, tip, viewport, 'start').top).toBe(496);
    expect(placeHelpTip({ left: 20, right: 52, top: 20, bottom: 52 }, { width: 260, height: 590 }, viewport, 'start').top).toBe(56);
  });
});
