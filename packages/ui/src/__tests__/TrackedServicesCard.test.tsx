// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppShell } from '../AppShell.js';
import { TrackedServicesCard, normalizeTrackedPattern } from '../components/TrackedServicesCard.js';
import { DEFAULT_UI_PREFERENCES, type HostBridge } from '../host-bridge.js';

afterEach(cleanup);

function setup(props: Partial<React.ComponentProps<typeof TrackedServicesCard>> = {}) {
  const onChange = vi.fn();
  render(<TrackedServicesCard tracked={[]} onChange={onChange} isExtension {...props} />);
  return { onChange };
}

describe('normalizeTrackedPattern', () => {
  it('pozitif: şema, sorgu ve boşluk atılır, küçük harfe çevrilir', () => {
    expect(normalizeTrackedPattern('  HTTPS://API.Kurum.com/V1?x=1 ')).toBe('api.kurum.com/v1');
    expect(normalizeTrackedPattern('/GraphQL')).toBe('/graphql');
  });
  it('negatif: boş ve aşırı uzun girdi reddedilir', () => {
    expect(normalizeTrackedPattern('   ')).toBeNull();
    expect(normalizeTrackedPattern('https://')).toBeNull();
    expect(normalizeTrackedPattern('a'.repeat(201))).toBeNull();
  });
});

describe('TrackedServicesCard — izleme listesi düzenleme', () => {
  it('boş liste "tüm servisler izleniyor" der; Ekle boşken kapalıdır', () => {
    setup();
    expect(screen.getByText('Şu an tüm servisler izleniyor.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Ekle/ })).toBeDisabled();
  });

  it('Enter ile eklenir (normalleştirilmiş) ve alan temizlenir', async () => {
    const { onChange } = setup({ tracked: ['a.test'] });
    const input = screen.getByLabelText('Servis adresi');
    await userEvent.type(input, 'HTTPS://Api.Kurum.com/v1{Enter}');
    expect(onChange).toHaveBeenCalledWith(['a.test', 'api.kurum.com/v1']);
    expect(input).toHaveValue('');
  });

  it('negatif: aynı adres ikinci kez eklenmez ve role=alert ile söylenir', async () => {
    const { onChange } = setup({ tracked: ['a.test'] });
    await userEvent.type(screen.getByLabelText('Servis adresi'), 'A.test{Enter}');
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('zaten listede');
  });

  it('negatif: 50 adres dolunca yenisi eklenmez', async () => {
    const full = Array.from({ length: 50 }, (_, i) => `h${i}.test`);
    const { onChange } = setup({ tracked: full });
    await userEvent.type(screen.getByLabelText('Servis adresi'), 'yeni.test{Enter}');
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('En fazla 50');
  });

  it('kaldır düğmesi adresi listeden çıkarır; ad erişilebilirdir', async () => {
    const { onChange } = setup({ tracked: ['a.test', 'b.test'] });
    expect(screen.queryByText('Şu an tüm servisler izleniyor.')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'a.test adresini listeden kaldır' }));
    expect(onChange).toHaveBeenCalledWith(['b.test']);
  });
});

describe('TrackedServicesCard — hata veren servis önerileri', () => {
  const hosts = [
    { host: 'api.kurum.com', count: 4 },
    { host: 'cdn.baska.com', count: 1 },
  ];

  it('pozitif: "İzle" servisi listeye ekler; sayı görünür', async () => {
    const { onChange } = setup({ observedHosts: hosts });
    const list = screen.getByRole('list', { name: 'Hata veren servisler' });
    expect(within(list).getByText('4 hata')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'api.kurum.com servisini izle' }));
    expect(onChange).toHaveBeenCalledWith(['api.kurum.com']);
  });

  it('negatif: zaten izlenen servis (alt alan dahil) tekrar önerilmez', () => {
    setup({ tracked: ['kurum.com'], observedHosts: hosts });
    expect(screen.queryByRole('button', { name: 'api.kurum.com servisini izle' })).toBeNull();
    expect(screen.getByRole('button', { name: 'cdn.baska.com servisini izle' })).toBeInTheDocument();
  });

  it('hepsi izleniyorsa bunu söyler', () => {
    setup({ tracked: ['kurum.com', 'baska.com'], observedHosts: hosts });
    expect(screen.getByText('Hata veren tüm servisler zaten izleniyor.')).toBeInTheDocument();
  });

  it('eklentide öneri yokken ipucu, webde öneri alanı hiç görünmez', () => {
    setup();
    expect(screen.getByText('Kayıt sırasında hata veren servisler burada listelenir.')).toBeInTheDocument();
    cleanup();
    setup({ isExtension: false });
    expect(screen.queryByText('Kayıtta hata veren servisler')).toBeNull();
  });
});

describe('AppShell — izleme listesi kalıcılaşır', () => {
  it('Ayarlar’dan eklenen adres ekip ayarına yazılır ve yeniden açıldığında listede kalır', async () => {
    const saveTeamConfig = vi.fn();
    const bridge: HostBridge = {
      mode: 'web',
      copyText: vi.fn().mockResolvedValue(true),
      downloadBinary: vi.fn(),
      loadPreferences: () => ({ ...DEFAULT_UI_PREFERENCES }),
      savePreferences: vi.fn(),
      saveTeamConfig,
    };
    render(<AppShell bridge={bridge} />);
    await userEvent.click(screen.getByRole('button', { name: 'Ayarlar' }));
    await userEvent.type(screen.getByLabelText('Servis adresi'), 'api.kurum.com{Enter}');

    expect(saveTeamConfig).toHaveBeenCalledTimes(1);
    expect(saveTeamConfig.mock.calls[0]?.[0].capture.trackedEndpoints).toEqual(['api.kurum.com']);
    const list = screen.getByRole('list', { name: 'Takip edilen adresler' });
    expect(within(list).getByText('api.kurum.com')).toBeInTheDocument();
  });
});
