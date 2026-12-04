import { useRef } from 'react';

export interface ViewTabsProps<T extends string> {
  /** Sekme listesinin erişilebilir adı. */
  label: string;
  /** Sekme ve panel kimlikleri için ön ek (sayfada benzersiz olmalı). */
  idBase: string;
  value: T;
  options: readonly (readonly [T, string])[];
  onChange: (next: T) => void;
}

/** Seçili sekmeye bağlı panelin özellikleri: `<div {...tabPanelProps(idBase, value)}>`. */
export function tabPanelProps(idBase: string, value: string) {
  return {
    id: `${idBase}-panel`,
    role: 'tabpanel' as const,
    'aria-labelledby': `${idBase}-tab-${value}`,
  };
}

/**
 * WAI-ARIA sekmeleri (otomatik etkinleşme): ok tuşları döner, Home/End uçlara gider,
 * yalnızca seçili sekme Tab sırasındadır (roving tabindex).
 */
export function ViewTabs<T extends string>({ label, idBase, value, options, onChange }: ViewTabsProps<T>) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);

  function move(to: number) {
    const idx = (to + options.length) % options.length;
    const next = options[idx]![0];
    onChange(next);
    refs.current[idx]?.focus();
  }

  return (
    <div className="qc-tabs" role="tablist" aria-label={label}>
      {options.map(([key, text], idx) => {
        const selected = key === value;
        return (
          <button
            key={key}
            ref={(el) => {
              refs.current[idx] = el;
            }}
            id={`${idBase}-tab-${key}`}
            type="button"
            role="tab"
            className="qc-tab"
            aria-selected={selected}
            aria-controls={`${idBase}-panel`}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(key)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowRight') {
                e.preventDefault();
                move(idx + 1);
              } else if (e.key === 'ArrowLeft') {
                e.preventDefault();
                move(idx - 1);
              } else if (e.key === 'Home') {
                e.preventDefault();
                move(0);
              } else if (e.key === 'End') {
                e.preventDefault();
                move(options.length - 1);
              }
            }}
          >
            {text}
          </button>
        );
      })}
    </div>
  );
}
