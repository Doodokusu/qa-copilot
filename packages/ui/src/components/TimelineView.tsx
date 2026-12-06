import { useId, useState, type ReactNode } from 'react';
import {
  Keyboard,
  Lock,
  MousePointerClick,
  Navigation,
  Send,
  Server,
  ServerCrash,
  Terminal,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react';
import {
  TIMELINE_GROUP_LABELS,
  describeTimelineEvent,
  formatEvidenceTime,
  type TimelineEventKind,
  type TimelineGroup,
  type TimelineItem,
} from '../timeline.js';
import { StateView } from './StateView.js';

/** Her olay türü kendi simgesini alır; renk yalnızca önem düzeyini (hata/uyarı/gizlilik) taşır. */
const EVENT_ICONS: Record<TimelineEventKind, LucideIcon> = {
  click: MousePointerClick,
  input: Keyboard,
  navigate: Navigation,
  submit: Send,
  blocked: Lock,
  network: ServerCrash,
  'network-request': Server,
  console: Terminal,
  warn: TriangleAlert,
};

const GROUP_ORDER: TimelineGroup[] = ['steps', 'network', 'console'];

export interface TimelineViewProps {
  items: TimelineItem[];
  hiddenCount: number;
  expanded?: boolean;
  onToggleExpand?: (() => void) | undefined;
  renderEvidence?: (item: TimelineItem) => ReactNode;
  /** Ortak "Kanıt ve zaman çizgisi" kartının içinde gömülü çizilir (ayrı .qc-card çerçevesi yok). */
  embedded?: boolean | undefined;
}

/**
 * "Neler yaşandı": her olay türü ayrı simgeli bir düğümdür (tıklama, giriş, gezinme, gönderim, gizli alan, ağ,
 * konsol, uyarı). Hata düğümleri dolu kırmızı, uyarı dolu sarı, gizlilik koruması yeşil, olağan olaylar halkadır;
 * önem ayrıca ekran okuyucu metniyle belirtilir. Birden çok grup varsa gruba göre süzülebilir.
 */
export function TimelineView({ items, hiddenCount, expanded = false, onToggleExpand, renderEvidence, embedded = false }: TimelineViewProps) {
  const [group, setGroup] = useState<TimelineGroup | null>(null);
  const [openEvidence, setOpenEvidence] = useState<string | null>(null);
  const evidenceId = useId();
  const events = items.map((item) => ({ item, event: describeTimelineEvent(item) }));
  const counts = new Map<TimelineGroup, number>();
  for (const { event } of events) counts.set(event.group, (counts.get(event.group) ?? 0) + 1);
  const groups = GROUP_ORDER.filter((g) => counts.has(g));
  // Süzülen grup artık yoksa (yeni olaylar geldi) tümüne dön
  const active = group !== null && counts.has(group) ? group : null;
  const shown = active ? events.filter(({ event }) => event.group === active) : events;
  const Heading = embedded ? 'h3' : 'h2';

  return (
    <div className={embedded ? 'qc-card-pad qc-evidence-sub' : 'qc-card qc-card-pad'}>
      <Heading className="qc-h2">Neler yaşandı</Heading>
      {groups.length > 1 && (
        <div className="qc-filter-bar" role="group" aria-label="Olay türüne göre süz">
          <button type="button" className="qc-filter-chip" aria-pressed={active === null} onClick={() => setGroup(null)}>
            Tümü ({items.length})
          </button>
          {groups.map((g) => (
            <button
              key={g}
              type="button"
              className="qc-filter-chip"
              aria-pressed={active === g}
              onClick={() => setGroup(active === g ? null : g)}
            >
              {TIMELINE_GROUP_LABELS[g]} ({counts.get(g)})
            </button>
          ))}
        </div>
      )}
      {items.length === 0 ? (
        <StateView
          variant="empty"
          title="Kaydedilen olay yok"
          description="Adım ya da hata seçili değil; rapor yalnızca notla hazırlanır."
        />
      ) : (
        <ol className="qc-timeline" aria-label="Olay zaman çizgisi">
          {shown.map(({ item, event }) => {
            const Icon = EVENT_ICONS[event.kind];
            const key = `${item.kind}:${item.id}`;
            const canOpen = renderEvidence && (item.kind === 'network' || item.kind === 'console');
            const isOpen = canOpen && openEvidence === key;
            const evidenceLabel = isOpen ? 'Kanıtı kapat' : 'Kanıtı aç';
            const displayedTime = formatEvidenceTime(item.time);
            return (
            <li
                key={key}
              className={`qc-timeline-item is-${item.severity}${event.kind === 'blocked' ? ' is-safe' : ''}`}
            >
              <span className="qc-timeline-node" aria-hidden="true" title={event.label}>
                <Icon size={12} strokeWidth={2.4} />
              </span>
                <time
                  className="qc-timeline-time qc-tabular"
                  dateTime={displayedTime === item.time ? undefined : item.time}
                  title={displayedTime === item.time ? undefined : item.time}
                >{displayedTime}</time>
              <span className="qc-timeline-body">
                {item.severity === 'error' ? (
                  <span className="qc-sr-only">Hata: </span>
                ) : item.severity === 'warn' ? (
                  <span className="qc-sr-only">Uyarı: </span>
                ) : (
                  <span className="qc-sr-only">{event.label}: </span>
                )}
                <span className="qc-timeline-text">{item.text}</span>
                {item.detail && <span className="qc-timeline-detail">{item.detail}</span>}
                  {canOpen && (
                    <button
                      type="button"
                      className="qc-link-btn qc-timeline-evidence-action"
                      aria-label={`${evidenceLabel}: ${item.text}`}
                      aria-expanded={Boolean(isOpen)}
                      aria-controls={isOpen ? evidenceId : undefined}
                      onClick={() => setOpenEvidence(isOpen ? null : key)}
                    >{evidenceLabel}</button>
                  )}
              </span>
                {isOpen && <div className="qc-timeline-evidence" id={evidenceId}>{renderEvidence(item)}</div>}
            </li>
            );
          })}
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
