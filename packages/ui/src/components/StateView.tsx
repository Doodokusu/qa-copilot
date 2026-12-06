export interface StateViewProps {
  variant: 'empty' | 'loading' | 'error';
  title: string;
  description?: string | undefined;
  /** Yükleniyor durumunda gösterilecek skeleton satır sayısı (varsayılan 3). */
  lines?: number | undefined;
  actionLabel?: string | undefined;
  onAction?: (() => void) | undefined;
}

/**
 * Ortak durum bileşeni (boş / yükleniyor + skeleton / hata).
 * Zero-Confusion & WCAG 2.1 AA:
 * - loading: role="status" + aria-live="polite" + prefers-reduced-motion uyumlu skeleton
 * - error: role="alert" + eylem düğmesi desteği
 * - empty: yalın, tek odaklı yönlendirme
 */
export function StateView({
  variant,
  title,
  description,
  lines = 3,
  actionLabel,
  onAction,
}: StateViewProps) {
  if (variant === 'loading') {
    const count = Math.max(1, Math.min(6, lines));
    const widths = ['', 'is-med', 'is-short'];
    return (
      <div className="qc-state" role="status" aria-live="polite" aria-busy="true">
        {/* İskelet yüzeye karşı ≈ 1,1:1: beklemeyi fark ettiren gösterge .qc-spin (≥ 3:1) ve başlık metnidir */}
        <span className="qc-state-title qc-wrap-row">
          <span className="qc-spin" aria-hidden="true" />
          {title}
        </span>
        {description && <span className="qc-state-desc">{description}</span>}
        <div className="qc-skeleton-stack" aria-hidden="true">
          {Array.from({ length: count }, (_, idx) => (
            <div key={idx} className={`qc-skeleton-line ${widths[idx % widths.length] ?? ''}`.trim()} />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div
      className={`qc-state ${variant === 'error' ? 'is-error' : ''}`.trim()}
      role={variant === 'error' ? 'alert' : 'status'}
    >
      {variant === 'empty' && (
        <span className="qc-icon-well" aria-hidden="true">
          <svg width="16" height="16" viewBox="0 0 26 26" fill="none">
            <circle cx="13" cy="13" r="10" stroke="currentColor" strokeWidth="1.8" />
            <path
              d="M5 14h4l1.8-4.2 2.8 7.6 2-5H21"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </span>
      )}
      <div className="qc-state-title">{title}</div>
      {description && <div className="qc-state-desc">{description}</div>}
      {actionLabel && onAction && (
        <div style={{ marginTop: 'var(--space-1)' }}>
          <button type="button" className="qc-btn qc-btn-sm" onClick={onAction}>
            {actionLabel}
          </button>
        </div>
      )}
    </div>
  );
}
