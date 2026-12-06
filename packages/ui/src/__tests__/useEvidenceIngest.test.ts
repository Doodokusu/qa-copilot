// @vitest-environment happy-dom
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useEvidenceIngest } from '../hooks/useEvidenceIngest.js';

/**
 * Tek mesaj, tek yer (SKILL §1 Temel 2): eylemi gerektiren uyarı ekranda kalır, bildirim aynı metni yinelemez.
 * Bildirim (toast) yalnızca uyarı gerektirmeyen sonuçlar içindir.
 */
function setup() {
  const setInlineAlert = vi.fn();
  const notify = vi.fn();
  const { result } = renderHook(() =>
    useEvidenceIngest({
      setBundle: vi.fn(),
      setSelected: vi.fn(),
      setInlineAlert,
      setStep: vi.fn(),
      notify,
      teamConfig: null,
      pasteBlocked: true,
    }),
  );
  return { result, setInlineAlert, notify };
}

describe('kanıt alımı: uyarı ile bildirim aynı mesajı yinelemez', () => {
  it('okunamayan HAR yalnızca satır içi uyarı verir', () => {
    const { result, setInlineAlert, notify } = setup();
    act(() => result.current.ingestTextContent('{ bu json değil', 'bozuk.har', 15));
    expect(setInlineAlert).toHaveBeenLastCalledWith(expect.objectContaining({ tone: 'warn' }));
    expect(notify).not.toHaveBeenCalled();
  });

  it('boş metin de yalnızca uyarı verir', () => {
    const { result, setInlineAlert, notify } = setup();
    act(() => result.current.ingestTextContent('   ', 'bos.txt', 3));
    expect(setInlineAlert).toHaveBeenLastCalledWith(expect.objectContaining({ tone: 'warn' }));
    expect(notify).not.toHaveBeenCalled();
  });

  it('sorunsuz alım uyarıyı kaldırır ve kısa bildirim verir', () => {
    const { result, setInlineAlert, notify } = setup();
    act(() => result.current.ingestTextContent('sadece bir not', 'not.txt', 14));
    expect(setInlineAlert).toHaveBeenLastCalledWith(null);
    expect(notify).toHaveBeenCalledTimes(1);
  });
});
