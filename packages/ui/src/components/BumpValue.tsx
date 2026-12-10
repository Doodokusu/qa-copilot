import { useEffect, useRef, useState, type CSSProperties } from 'react';

export interface BumpValueProps {
  value: number;
  className?: string | undefined;
  style?: CSSProperties | undefined;
  /** Sayı ilk kez bir olayla beliriyorsa (ör. "alan yok" → "2 alan") ilk görünüşte de bir kez oynar. */
  animateOnMount?: boolean | undefined;
}

/**
 * Sayaç rakamı (Dalga B, Dalga F'de paket özeti ve gizlilik adımına genişledi): değer değiştiğinde öğe yenilenir
 * ve CSS animasyonu (`qc-bump`, ≤ 120 ms) bir kez oynar. İlk görünüşte ve aynı değerle yeniden çizimde oynamaz.
 */
export function BumpValue({ value, className, style, animateOnMount = false }: BumpValueProps) {
  const prev = useRef(value);
  const [bumps, setBumps] = useState(animateOnMount ? 1 : 0);
  useEffect(() => {
    if (prev.current === value) return;
    prev.current = value;
    setBumps((n) => n + 1);
  }, [value]);
  const classes = ['qc-tabular', className, bumps > 0 ? 'qc-bump' : undefined].filter(Boolean).join(' ');
  return (
    <b key={bumps} className={classes} style={style}>
      {value}
    </b>
  );
}
