// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ViewTabs, tabPanelProps } from '../components/ViewTabs.js';

afterEach(cleanup);

const OPTIONS = [
  ['preview', 'Önizleme'],
  ['markdown', 'Markdown'],
  ['plain', 'Düz Metin'],
  ['json', 'JSON'],
] as const;

function Harness({ onChange = () => {} }: { onChange?: (v: string) => void }) {
  const [v, setV] = useState<string>('preview');
  return (
    <>
      <ViewTabs
        label="Görünüm biçimi"
        idBase="vt"
        value={v}
        options={OPTIONS}
        onChange={(x) => {
          setV(x);
          onChange(x);
        }}
      />
      <div {...tabPanelProps('vt', v)}>panel:{v}</div>
    </>
  );
}

describe('ViewTabs — WAI-ARIA sekmeleri', () => {
  it('tablist, 4 sekme ve yalnızca seçili olanın aria-selected=true olduğu', () => {
    render(<Harness />);
    expect(screen.getByRole('tablist', { name: 'Görünüm biçimi' })).toBeInTheDocument();
    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((t) => t.textContent)).toEqual(['Önizleme', 'Markdown', 'Düz Metin', 'JSON']);
    expect(tabs.map((t) => t.getAttribute('aria-selected'))).toEqual(['true', 'false', 'false', 'false']);
  });

  it('tek sekme Tab ile erişilebilir (roving tabindex)', () => {
    render(<Harness />);
    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((t) => t.getAttribute('tabindex'))).toEqual(['0', '-1', '-1', '-1']);
  });

  it('tıklama seçer ve panel etiketi seçili sekmeye bağlanır', async () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    await userEvent.click(screen.getByRole('tab', { name: 'JSON' }));
    expect(onChange).toHaveBeenCalledWith('json');
    const panel = screen.getByRole('tabpanel');
    expect(panel).toHaveTextContent('panel:json');
    expect(panel).toHaveAccessibleName('JSON');
  });

  it('ok tuşları sekmeler arasında döner, Home/End uçlara gider ve odak seçimi izler', async () => {
    render(<Harness />);
    screen.getByRole('tab', { name: 'Önizleme' }).focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: 'Markdown' })).toHaveFocus();
    expect(screen.getByRole('tab', { name: 'Markdown' })).toHaveAttribute('aria-selected', 'true');
    await userEvent.keyboard('{End}');
    expect(screen.getByRole('tab', { name: 'JSON' })).toHaveFocus();
    await userEvent.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: 'Önizleme' })).toHaveFocus(); // sona gelince başa sarar
    await userEvent.keyboard('{ArrowLeft}');
    expect(screen.getByRole('tab', { name: 'JSON' })).toHaveFocus();
    await userEvent.keyboard('{Home}');
    expect(screen.getByRole('tab', { name: 'Önizleme' })).toHaveFocus();
  });
});
