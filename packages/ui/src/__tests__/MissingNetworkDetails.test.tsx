// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, renderHook, screen, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MissingNetworkDetails } from '../components/MissingNetworkDetails.js';
import { useNetworkDetailOrigins } from '../hooks/useNetworkDetailOrigins.js';
import type { HostBridge } from '../host-bridge.js';

afterEach(cleanup);

const url = 'https://api.example.test/orders?id=42';

describe('Ayrıntısı olmayan ağ çağrısı', () => {
  it('kayıt sürerken kapsam dışı servisi söyler; tek tık kökeni ekler ve yeni çağrılar için durumu yazar', async () => {
    const user = userEvent.setup();
    const control = { origins: [] as string[], add: vi.fn(async () => true) };
    const { rerender } = render(<MissingNetworkDetails url={url} live control={control} />);
    expect(screen.getByText(/Bu servis kayıt kapsamı dışında/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Bu servisin ayrıntılarını kaydet' }));
    expect(control.add).toHaveBeenCalledWith('https://api.example.test');
    rerender(<MissingNetworkDetails url={url} live control={{ ...control, origins: ['https://api.example.test'] }} />);
    expect(screen.getByRole('status')).toHaveTextContent('Bu servisin yeni çağrıları ayrıntılı kaydedilir.');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('kayıt bittikten sonra eklenen servis sonraki kayıtta ayrıntılı kaydedilir', () => {
    render(<MissingNetworkDetails url={url} live={false} control={{ origins: ['https://api.example.test'], add: vi.fn() }} />);
    expect(screen.getByRole('status')).toHaveTextContent('Sonraki kayıtta bu servisin ayrıntıları kaydedilir.');
  });

  it('eklenemezse yalın uyarı verir; köprü desteklemiyorsa yalnız neden yazılır', async () => {
    const user = userEvent.setup();
    render(<MissingNetworkDetails url={url} live control={{ origins: [], add: vi.fn(async () => false) }} />);
    await user.click(screen.getByRole('button', { name: 'Bu servisin ayrıntılarını kaydet' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Eklenemedi.');
    cleanup();
    render(<MissingNetworkDetails url={url} live={false} />);
    expect(screen.getByText('Bu çağrının ayrıntıları kaydedilmedi.')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('http(s) olmayan adreste düğme çıkmaz', () => {
    render(<MissingNetworkDetails url="data:text/plain,x" live control={{ origins: [], add: vi.fn() }} />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});

describe('useNetworkDetailOrigins', () => {
  function bridge(stored: string[], write = vi.fn(async (next: string[]) => next)) {
    return {
      bridge: { getNetworkDetailOrigins: vi.fn(async () => stored), setNetworkDetailOrigins: write } as unknown as HostBridge,
      write,
    };
  }

  it('saklanan listeyi okur; ekleme yazar ve "Ağ ayrıntılarını kaydet" tercihini açar, kaldırma tercihi değiştirmez', async () => {
    const { bridge: b, write } = bridge(['https://a.example.test']);
    const onAdded = vi.fn();
    const { result } = renderHook(() => useNetworkDetailOrigins(b, onAdded));
    await waitFor(() => expect(result.current?.origins).toEqual(['https://a.example.test']));
    await act(async () => { await result.current!.add('https://b.example.test'); });
    expect(write).toHaveBeenLastCalledWith(['https://a.example.test', 'https://b.example.test']);
    expect(onAdded).toHaveBeenCalledTimes(1);
    await act(async () => { await result.current!.remove('https://a.example.test'); });
    expect(result.current?.origins).toEqual(['https://b.example.test']);
    expect(onAdded).toHaveBeenCalledTimes(1);
  });

  it('yazma reddedilirse (ör. sınır) liste değişmez ve tercih açılmaz', async () => {
    const { bridge: b } = bridge([], vi.fn(async () => { throw new Error('sınır'); }));
    const onAdded = vi.fn();
    const { result } = renderHook(() => useNetworkDetailOrigins(b, onAdded));
    let saved = true;
    await act(async () => { saved = await result.current!.add('https://b.example.test'); });
    expect(saved).toBe(false);
    expect(result.current?.origins).toEqual([]);
    expect(onAdded).not.toHaveBeenCalled();
  });

  it('köprü desteklemiyorsa (web) undefined döner', () => {
    const { result } = renderHook(() => useNetworkDetailOrigins({} as HostBridge, vi.fn()));
    expect(result.current).toBeUndefined();
  });
});
