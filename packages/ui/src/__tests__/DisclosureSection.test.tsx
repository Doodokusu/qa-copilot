// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DisclosureSection } from '../components/DisclosureSection.js';

afterEach(cleanup);

describe('DisclosureSection — başlığa katlanan ayrıntı bölümü', () => {
  it('kapalıyken başlık ve tek satır özet görünür, içerik DOM’da kalır ama gizlidir', () => {
    render(
      <DisclosureSection id="triage" title="Ön değerlendirme" summary="Sunucu veya API" open={false} onToggle={() => {}}>
        <textarea aria-label="Değerlendirme" defaultValue="yazılan" />
      </DisclosureSection>,
    );
    const toggle = screen.getByRole('button', { name: /Ön değerlendirme/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(toggle).toHaveTextContent('Sunucu veya API');
    const body = document.getElementById(toggle.getAttribute('aria-controls')!)!;
    expect(body).not.toBeVisible();
    expect(screen.getByLabelText('Değerlendirme')).toHaveValue('yazılan');
  });

  it('açıkken içerik görünür ve özet tekrar edilmez; tıklama ve klavye onToggle çağırır', () => {
    const onToggle = vi.fn();
    render(
      <DisclosureSection id="tech" title="Teknik kanıt özeti" summary="JSON" open onToggle={onToggle}>
        <p>içerik</p>
      </DisclosureSection>,
    );
    const toggle = screen.getByRole('button', { name: 'Teknik kanıt özeti' });
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('içerik')).toBeVisible();
    expect(screen.queryByText('JSON')).not.toBeInTheDocument();
    fireEvent.click(toggle);
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it('kaynak göstergesi kapalıyken de başlık satırında kalır ve düğmenin içine girmez', () => {
    render(
      <DisclosureSection id="checks" title="Doğrulanması önerilen noktalar" summary="2 nokta" open={false} onToggle={() => {}}
        meta={<span>AI güncelledi</span>}>
        <p>x</p>
      </DisclosureSection>,
    );
    expect(screen.getByText('AI güncelledi')).toBeVisible();
    expect(screen.getByRole('button', { name: /Doğrulanması/ })).not.toHaveTextContent('AI güncelledi');
  });
});
