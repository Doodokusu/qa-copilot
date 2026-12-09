// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ByoChatPanel, type ByoChatPanelProps } from '../components/ByoChatPanel.js';

afterEach(cleanup);

const props = (over: Partial<ByoChatPanelProps> = {}): ByoChatPanelProps => ({
  copied: false,
  showImport: false,
  onToggleImport: vi.fn(),
  jsonInput: '',
  onJsonChange: vi.fn(),
  onCopyPrompt: vi.fn(),
  onApply: vi.fn(),
  hasExternalDraft: false,
  onRevertToLocal: vi.fn(),
  ...over,
});

describe('ByoChatPanel: tek odak ve anlaşılır etiketler', () => {
  it('yanıt alanı aç/kapa düğmesi teknik terim taşımaz ve açık/kapalı durumunu bildirir', () => {
    const { rerender } = render(<ByoChatPanel {...props()} />);
    const toggle = screen.getByRole('button', { name: 'Yanıtı yapıştır' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    rerender(<ByoChatPanel {...props({ showImport: true })} />);
    expect(screen.getByRole('button', { name: 'Kapat' })).toHaveAttribute('aria-expanded', 'true');
  });

  it('"Taslağa uygula" birincil düğmeyle yarışmaz (alt çubukta "Raporu kopyala" birincildir)', () => {
    render(<ByoChatPanel {...props({ showImport: true, jsonInput: '{"title":"x"}' })} />);
    expect(screen.getByRole('button', { name: 'Taslağa uygula' })).not.toHaveClass('qc-btn-primary');
  });

  it('yanıt alanı boşken "Taslağa uygula" devre dışıdır; metin gelince çalışır', async () => {
    const onApply = vi.fn();
    const { rerender } = render(<ByoChatPanel {...props({ showImport: true, jsonInput: '   ', onApply })} />);
    const apply = screen.getByRole('button', { name: 'Taslağa uygula' });
    expect(apply).toBeDisabled();
    await userEvent.click(apply);
    expect(onApply).not.toHaveBeenCalled();

    rerender(<ByoChatPanel {...props({ showImport: true, jsonInput: '{"title":"x"}', onApply })} />);
    await userEvent.click(screen.getByRole('button', { name: 'Taslağa uygula' }));
    expect(onApply).toHaveBeenCalledTimes(1);
  });
});
