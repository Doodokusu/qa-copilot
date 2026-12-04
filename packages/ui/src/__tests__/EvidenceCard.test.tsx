// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import type { EvidenceFile } from '@qa-copilot/core';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EvidenceCard } from '../components/EvidenceCard.js';

afterEach(cleanup);

const IMG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const shot = (over: Partial<EvidenceFile> = {}): EvidenceFile => ({
  id: 'f1',
  name: 'screenshot.png',
  mimeType: 'image/png',
  sizeBytes: 68,
  kind: 'screenshot',
  dataUrl: IMG,
  ...over,
});

describe('EvidenceCard', () => {
  it('gerçek ekran görüntüsünü erişilebilir alternatif metinle gösterir', () => {
    render(<EvidenceCard screenshot={shot()} facts={{ network: 1, console: 2, steps: 3 }} />);
    const img = screen.getByRole('img', { name: /ekran görüntüsü/i });
    expect(img).toHaveAttribute('src', IMG);
  });

  it('gizlenen alan sayısını yazar; yoksa "gizlenen alan yok" der', () => {
    const { rerender } = render(
      <EvidenceCard screenshot={shot({ blurredAreasCount: 3 })} facts={{ network: 0, console: 0, steps: 0 }} />,
    );
    expect(screen.getByText('3 alan gizlendi')).toBeInTheDocument();
    rerender(<EvidenceCard screenshot={shot()} facts={{ network: 0, console: 0, steps: 0 }} />);
    expect(screen.getByText('Görselde gizlenen alan yok')).toBeInTheDocument();
  });

  it('ekran görüntüsü yoksa boş durum gösterir, resim çizmez', () => {
    render(<EvidenceCard facts={{ network: 0, console: 0, steps: 2 }} />);
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.getByText('Ekran görüntüsü eklenmedi')).toBeInTheDocument();
  });

  it('sayaçları etiketleriyle verir; hata varsa vurgular', () => {
    render(<EvidenceCard screenshot={shot()} facts={{ network: 2, console: 0, steps: 5 }} />);
    const list = screen.getByRole('list', { name: 'Kanıt özeti' });
    const cells = within(list).getAllByRole('listitem');
    expect(cells.map((c) => c.textContent)).toEqual(['2ağ hatası', '0konsol hatası', '5adım']);
    expect(cells[0]).toHaveClass('has-error');
    expect(cells[1]).not.toHaveClass('has-error');
  });

  it('"Alan gizle" eylemi görsel varken sunulur, alan gizlenmişse "Alanı düzenle" olur ve tıklanınca çağrılır', async () => {
    const onHideAreas = vi.fn();
    const { rerender } = render(
      <EvidenceCard screenshot={shot()} facts={{ network: 0, console: 0, steps: 0 }} onHideAreas={onHideAreas} />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Görselde alan gizle' }));
    expect(onHideAreas).toHaveBeenCalledTimes(1);

    rerender(
      <EvidenceCard
        screenshot={shot({ blurredAreasCount: 2 })}
        facts={{ network: 0, console: 0, steps: 0 }}
        onHideAreas={onHideAreas}
      />,
    );
    const editBtn = screen.getByRole('button', { name: 'Gizlenen alanları düzenle' });
    expect(editBtn).toHaveTextContent('Alanı düzenle');
    await userEvent.click(editBtn);
    expect(onHideAreas).toHaveBeenCalledTimes(2);
  });

  it('görsel yoksa ya da eylem verilmediyse "Alan gizle" görünmez', () => {
    const { rerender } = render(
      <EvidenceCard facts={{ network: 0, console: 0, steps: 0 }} onHideAreas={() => {}} />,
    );
    expect(screen.queryByRole('button', { name: 'Görselde alan gizle' })).toBeNull();
    rerender(<EvidenceCard screenshot={shot()} facts={{ network: 0, console: 0, steps: 0 }} />);
    expect(screen.queryByRole('button', { name: 'Görselde alan gizle' })).toBeNull();
  });
});
