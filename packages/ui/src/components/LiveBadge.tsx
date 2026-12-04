import { useEffect, useState } from 'react';

export interface LiveBadgeProps {
  /** Kaydın başladığı ISO zamanı. Yoksa ya da geçersizse süre gösterilmez. */
  startedAt?: string | undefined;
}

/** Geçen süreyi `mm:ss` (bir saati aşınca `h:mm:ss`) olarak biçimler. */
export function formatElapsed(ms: number): string {
  const total = Number.isFinite(ms) ? Math.max(0, Math.floor(ms / 1000)) : 0;
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

/** Kayıt başlangıcından beri geçen süreyi her saniye günceller; başlangıç yoksa ya da geçersizse `null`. */
export function useElapsed(startedAt?: string | undefined): string | null {
  const startMs = startedAt ? Date.parse(startedAt) : Number.NaN;
  const valid = Number.isFinite(startMs);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!valid) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [valid, startMs]);

  return valid ? formatElapsed(now - startMs) : null;
}

/**
 * Canlı kayıt göstergesi: nabız atan nokta + "Kayıt açık" + geçen süre.
 * Etiket dar ekranda görsel olarak gizlenebilir ama ekran okuyucuya açık kalır (`qc-live-label`).
 */
export function LiveBadge({ startedAt }: LiveBadgeProps) {
  const elapsed = useElapsed(startedAt);
  return (
    <div className="qc-live" role="status">
      <span className="qc-live-dot" aria-hidden="true" />
      <span className="qc-live-label">Kayıt açık</span>
      {elapsed !== null && <b className="qc-live-time qc-tabular">{elapsed}</b>}
    </div>
  );
}
