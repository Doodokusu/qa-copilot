import type { TimelineItem } from '../timeline.js';
import { StateView } from './StateView.js';

export interface TimelineViewProps {
  items: TimelineItem[];
  hiddenCount: number;
  expanded?: boolean;
  onToggleExpand?: (() => void) | undefined;
}

/** "Neler yaşandı": hata düğümleri dolu, olağan olaylar halka; hata/uyarı ayrıca metinle belirtilir. */
export function TimelineView({ items, hiddenCount, expanded = false, onToggleExpand }: TimelineViewProps) {
  return (
    <div className="qc-card qc-card-pad">
      <h2 className="qc-h2">Neler yaşandı</h2>
      {items.length === 0 ? (
        <StateView
          variant="empty"
          title="Kaydedilen olay yok"
          description="Adım ya da hata seçili değil; rapor yalnızca notla hazırlanır."
        />
      ) : (
        <ol className="qc-timeline" aria-label="Olay zaman çizgisi">
          {items.map((item) => (
            <li key={item.id} className={`qc-timeline-item is-${item.severity}`}>
              <span className="qc-timeline-node" aria-hidden="true" />
              <time className="qc-timeline-time qc-tabular">{item.time}</time>
              <span className="qc-timeline-body">
                {item.severity === 'error' && <span className="qc-sr-only">Hata: </span>}
                {item.severity === 'warn' && <span className="qc-sr-only">Uyarı: </span>}
                <span className="qc-timeline-text">{item.text}</span>
                {item.detail && <span className="qc-timeline-detail">{item.detail}</span>}
              </span>
            </li>
          ))}
        </ol>
      )}
      {hiddenCount > 0 && !onToggleExpand && (
        <p className="qc-timeline-more">{hiddenCount} olay daha raporda yer alıyor</p>
      )}
      {onToggleExpand && (hiddenCount > 0 || expanded) && (
        <div className="qc-timeline-more-row">
          {hiddenCount > 0 && (
            <span className="qc-timeline-more">{hiddenCount} olay daha raporda yer alıyor</span>
          )}
          <button
            type="button"
            className="qc-link-btn"
            aria-expanded={expanded}
            onClick={onToggleExpand}
          >
            {expanded ? 'Daha az göster' : 'Tümünü göster'}
          </button>
        </div>
      )}
    </div>
  );
}
