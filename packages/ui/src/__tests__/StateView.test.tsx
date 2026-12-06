// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StateView } from '../components/StateView.js';

afterEach(cleanup);

describe('StateView — ortak boş / yükleniyor / hata durum bileşeni', () => {
  it('loading durumunda role=status, aria-busy ve istenen sayıda skeleton satırı üretir', () => {
    const { container } = render(
      <StateView variant="loading" title="Alanlar yükleniyor" description="Jira şeması okunuyor" lines={4} />,
    );
    const status = screen.getByRole('status');
    expect(status).toHaveAttribute('aria-busy', 'true');
    expect(status).toHaveTextContent('Alanlar yükleniyor');
    expect(container.querySelectorAll('.qc-skeleton-line')).toHaveLength(4);
  });

  it('loading durumunu iskelet tek başına taşımaz: başlığın yanında görünür bir bekleme göstergesi (.qc-spin) vardır', () => {
    // İskelet çizgisi yüzeye karşı ≈ 1,1:1 (contrast-pairs.test.ts muaf listesi); fark edilen gösterge ≥ 3:1 olan .qc-spin
    const { container } = render(<StateView variant="loading" title="Jira alanları okunuyor" />);
    const spin = container.querySelector('.qc-spin');
    expect(spin).not.toBeNull();
    expect(spin).toHaveAttribute('aria-hidden', 'true');
    expect(spin!.closest('.qc-state-title')).toHaveTextContent('Jira alanları okunuyor');
  });

  it('error durumunda role=alert kullanır ve eylem düğmesini tetikler', async () => {
    const onRetry = vi.fn();
    render(
      <StateView
        variant="error"
        title="Bağlantı kurulamadı"
        description="Sunucu adresini kontrol et."
        actionLabel="Tekrar Dene"
        onAction={onRetry}
      />,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Bağlantı kurulamadı');
    await userEvent.click(screen.getByRole('button', { name: 'Tekrar Dene' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('empty durumunda sakin yönlendirme metnini role=status ile gösterir', () => {
    render(<StateView variant="empty" title="Henüz kayıt yok" description="Dosya bırakarak başla." />);
    expect(screen.getByRole('status')).toHaveTextContent('Henüz kayıt yok');
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
