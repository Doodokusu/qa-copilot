import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';

export interface HelpTipProps {
  /** Ekran okuyucu ve buton etiketi (ör. "Yerel maskeleme hakkında") */
  label: string;
  /** Açılınca gösterilecek kısa açıklama (5–15 kelime) */
  text: string;
  /** Sağ kenara yakın yerlerde sola doğru açılması için 'end' verilebilir */
  align?: 'start' | 'end' | undefined;
}

/** Balonun ekran kenarına ve düğmeye uzaklığı (px). */
const EDGE = 8;
const GAP = 4;

/**
 * Balonu düğmeye göre yerleştirir ve ekranın içinde tutar: yatayda kenara kaydırılır, altta yer yoksa
 * düğmenin üstüne açılır. Koordinatlar `position: fixed` içindir (görünüm alanına göre).
 */
export function placeHelpTip(
  anchor: { left: number; right: number; top: number; bottom: number },
  tip: { width: number; height: number },
  viewport: { width: number; height: number },
  align: 'start' | 'end',
): { left: number; top: number } {
  const preferred = align === 'end' ? anchor.right - tip.width : anchor.left;
  const left = Math.max(EDGE, Math.min(preferred, viewport.width - tip.width - EDGE));
  const below = anchor.bottom + GAP;
  const above = anchor.top - GAP - tip.height;
  const top = below + tip.height > viewport.height - EDGE && above >= EDGE ? above : below;
  return { left: Math.round(left), top: Math.round(top) };
}

/**
 * Zero-Confusion `?` ipucu bileşeni (AGENTS.md §4.3 — banner yığını yerine odaklı ipucu).
 * - Tıklama ve klavyeyle (Enter/Space) açılır; Escape veya dışarı tıklamayla kapanır.
 * - Dokunma hedefi ≥ 32×32px (SKILL.md §9).
 * - Balon üst katmanda (`popover`) açılır: `overflow: hidden` kartlar onu kırpamaz; düğmenin konumuna
 *   göre yerleşir ve 320px'te de ekrandan taşmaz (kaydırma ve yeniden boyutlandırmada izler).
 */
export function HelpTip({ label, text, align = 'start' }: HelpTipProps) {
  const [open, setOpen] = useState(false);
  const tipId = useId();
  const rootRef = useRef<HTMLSpanElement | null>(null);
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const tipRef = useRef<HTMLSpanElement | null>(null);

  useLayoutEffect(() => {
    const tip = tipRef.current;
    const btn = btnRef.current;
    if (!open || !tip || !btn) return;

    if (typeof tip.showPopover === 'function') {
      try {
        tip.showPopover();
      } catch {
        // Üst katman desteklenmiyorsa `position: fixed` yine kart kırpmasını aşar.
      }
    }

    function place() {
      if (!tip || !btn) return;
      const viewport = { width: document.documentElement.clientWidth, height: window.innerHeight };
      // Kaydırma çubuğu `100vw`'ye dahildir; kullanılabilir genişliği ölçerek sınırla
      tip.style.maxWidth = `${Math.max(0, viewport.width - EDGE * 2)}px`;
      const { left, top } = placeHelpTip(btn.getBoundingClientRect(), tip.getBoundingClientRect(), viewport, align);
      tip.style.left = `${left}px`;
      tip.style.top = `${top}px`;
    }

    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open, align, text]);

  useEffect(() => {
    if (!open) return;

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
      }
    }

    function onPointerDown(e: MouseEvent | PointerEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }

    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [open]);

  return (
    <span className="qc-helptip" ref={rootRef}>
      <button
        ref={btnRef}
        type="button"
        className="qc-helptip-btn"
        aria-label={label}
        aria-expanded={open}
        aria-controls={tipId}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="qc-helptip-glyph" aria-hidden="true">
          ?
        </span>
      </button>
      {open && (
        <span ref={tipRef} id={tipId} role="tooltip" popover="manual" className="qc-helptip-popover">
          {text}
        </span>
      )}
    </span>
  );
}
