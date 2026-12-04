import { useEffect, useId, useRef, useState } from 'react';

export interface HelpTipProps {
  /** Ekran okuyucu ve buton etiketi (ör. "Yerel maskeleme hakkında") */
  label: string;
  /** Açılınca gösterilecek kısa açıklama (5–15 kelime) */
  text: string;
  /** Sağ kenara yakın yerlerde sola doğru açılması için 'end' verilebilir */
  align?: 'start' | 'end' | undefined;
}

/**
 * Zero-Confusion `?` ipucu bileşeni (AGENTS.md §4.3 — banner yığını yerine odaklı ipucu).
 * - Tıklama ve klavyeyle (Enter/Space) açılır; Escape veya dışarı tıklamayla kapanır.
 * - Dokunma hedefi ≥ 32×32px (SKILL.md §9).
 */
export function HelpTip({ label, text, align = 'start' }: HelpTipProps) {
  const [open, setOpen] = useState(false);
  const tipId = useId();
  const rootRef = useRef<HTMLSpanElement | null>(null);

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
        <span
          id={tipId}
          role="tooltip"
          className={`qc-helptip-popover ${align === 'end' ? 'is-align-end' : ''}`.trim()}
        >
          {text}
        </span>
      )}
    </span>
  );
}
