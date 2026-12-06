// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppShell } from '../AppShell.js';
import { DEFAULT_UI_PREFERENCES, type HostBridge } from '../host-bridge.js';
import { createSampleEvidenceBundle } from '../sample-data.js';

afterEach(cleanup);

function makeBridge(): HostBridge {
  return {
    mode: 'web',
    copyText: vi.fn().mockResolvedValue(true),
    downloadBinary: vi.fn(),
    loadPreferences: () => DEFAULT_UI_PREFERENCES,
    savePreferences: vi.fn(),
  };
}

const nav = () => screen.getByRole('navigation', { name: 'Bulgu kaydı adımları' });
const stepBtn = (name: RegExp) => within(nav()).getByRole('button', { name });
const focusCards = (c: HTMLElement) => [...c.querySelectorAll('.qc-card.is-focus')];

describe('Kart ağırlıkları (Dalga C): her adımda tek "odak" kart, tamamlanmış özet "mühürlü"', () => {
  it('Adım 1, 2 ve 3\'ün her birinde tam olarak 1 odak kart vardır (kural: en fazla 1)', async () => {
    const { container } = render(<AppShell bridge={makeBridge()} initialBundle={createSampleEvidenceBundle()} />);
    expect(focusCards(container), 'adım 1').toHaveLength(1);
    await userEvent.click(stepBtn(/Kontrol Et/));
    expect(focusCards(container), 'adım 2').toHaveLength(1);
    await userEvent.click(screen.getByRole('button', { name: /Bulgu kaydını hazırla/ }));
    expect(focusCards(container), 'adım 3').toHaveLength(1);
  });

  it('odak kart o adımın ana görevidir: Adım 3\'te rapor kartı, Adım 1\'de kanıt seçimi', async () => {
    const { container } = render(<AppShell bridge={makeBridge()} initialBundle={createSampleEvidenceBundle()} />);
    expect(focusCards(container)[0]).toContainElement(screen.getByRole('checkbox', { name: /Kullanıcı adımları/ }));
    await userEvent.click(stepBtn(/Bulgu Kaydı/));
    expect(focusCards(container)[0]).toContainElement(screen.getByLabelText('Bulgu başlığı'));
  });

  it('Paylaşılacaklar özeti kontrol tamamlandıysa mühürlüdür; atlandıysa ya da eskidiyse sakin kalır', async () => {
    const { container } = render(<AppShell bridge={makeBridge()} initialBundle={createSampleEvidenceBundle()} />);
    const summary = () => screen.getByRole('region', { name: 'Paylaşılacaklar' });
    await userEvent.click(stepBtn(/Bulgu Kaydı/)); // kontrol atlandı
    expect(summary()).not.toHaveClass('is-sealed');

    await userEvent.click(stepBtn(/Kontrol Et/));
    await userEvent.click(screen.getByRole('button', { name: /Bulgu kaydını hazırla/ }));
    expect(summary()).toHaveClass('is-sealed');
    expect(container.querySelectorAll('.qc-card.is-sealed')).toHaveLength(1);

    await userEvent.click(stepBtn(/Yakala/));
    await userEvent.click(screen.getByRole('checkbox', { name: /Kullanıcı adımları/ }));
    await userEvent.click(stepBtn(/Bulgu Kaydı/));
    expect(summary()).not.toHaveClass('is-sealed'); // kapsam değişti
  });

  it('mühürlü özet ve odak kart aynı anda aynı kartta olmaz; mühür işareti ekran okuyucuya kapalıdır', async () => {
    const { container } = render(<AppShell bridge={makeBridge()} initialBundle={createSampleEvidenceBundle()} />);
    await userEvent.click(stepBtn(/Kontrol Et/));
    await userEvent.click(screen.getByRole('button', { name: /Bulgu kaydını hazırla/ }));
    expect(container.querySelectorAll('.qc-card.is-focus.is-sealed')).toHaveLength(0);
    expect(container.querySelector('.qc-sealed-mark')).toHaveAttribute('aria-hidden', 'true');
  });
});
