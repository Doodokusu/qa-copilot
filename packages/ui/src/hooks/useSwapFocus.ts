import { useLayoutEffect, useRef } from 'react';

/**
 * Başlat düğmesi beklerken yerini ayrı bir İptal düğmesine bırakır (İptal durum satırının sonundadır).
 * Tıklanan düğme DOM'dan kalkınca odak kaybolmasın: bekleme başlayınca İptal'e, bitince Başlat'a taşınır.
 * Kullanıcı odağı başka bir yere götürdüyse odak çalınmaz. `arm()` yalnızca kullanıcının başlattığı istekte çağrılır.
 * `useLayoutEffect`: odak, DOM değişir değişmez ve çizimden önce taşınır; aradaki an boyunca gövdede kalmaz
 * (`useEffect` çizimden sonra, gecikmeli çalışır; yavaş makinede odak bir süre kaybolur).
 */
export function useSwapFocus(busy: boolean) {
  const startRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const armed = useRef(false);
  useLayoutEffect(() => {
    if (!armed.current) return;
    const lost =
      !document.activeElement || document.activeElement === document.body;
    if (busy) {
      if (lost) cancelRef.current?.focus();
    } else {
      if (lost) startRef.current?.focus();
      armed.current = false;
    }
  }, [busy]);
  return {
    startRef,
    cancelRef,
    arm: () => {
      armed.current = true;
    },
  };
}
