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
        <span className="qc-state-title">{title}</span>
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
