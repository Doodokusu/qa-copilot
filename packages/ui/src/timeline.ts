import type { EvidenceBundle, UserStep } from '@qa-copilot/core';

export type TimelineKind = 'step' | 'network' | 'network-request' | 'console';
export type TimelineSeverity = 'normal' | 'error' | 'warn';

export interface TimelineItem {
  id: string;
  kind: TimelineKind;
  /** Yalnızca `kind: 'step'` için: kullanıcı adımının türü (tıklama, giriş, gezinme…). */
  action?: UserStep['action'];
  /** Kayıttaki özgün saat metni (ör. 14:20:07). */
  time: string;
  text: string;
  detail?: string;
  severity: TimelineSeverity;
}

export interface Timeline {
  items: TimelineItem[];
  /** Sınır yüzünden gösterilmeyen olay sayısı. */
  hiddenCount: number;
}

const MAX_CONSOLE_CHARS = 140;

const ISO_DATE_TIME = /^\d{4}-\d{2}-\d{2}T/;
const LOCAL_TIME = /^(?:(\d{2})-(\d{2}) )?(\d{1,2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?$/;

function eventTime(value: string, captured: Date): number {
  if (ISO_DATE_TIME.test(value)) return Date.parse(value);
  const match = LOCAL_TIME.exec(value);
  if (!match) return NaN;
  const [, month, day, hours, minutes, seconds, milliseconds = ''] = match;
  const date = new Date(captured);
  if (month && day) date.setMonth(Number(month) - 1, Number(day));
  date.setHours(Number(hours), Number(minutes), Number(seconds), Number(milliseconds.padEnd(3, '0')));
  return date.getTime();
}

export function formatEvidenceTime(value: string): string {
  return ISO_DATE_TIME.test(value) && Number.isFinite(Date.parse(value))
    ? new Date(value).toTimeString().slice(0, 8)
    : value;
}

function pathOf(url: string): string {
  try {
    const u = new URL(url);
    return u.pathname || '/';
  } catch {
    return url.length > 80 ? `${url.slice(0, 80)}…` : url;
  }
}

function clip(text: string, max: number): string {
  const first = text.split('\n')[0] ?? '';
  return first.length > max ? `${first.slice(0, max)}…` : first;
}

/**
 * Maskelenmiş paketten tek bir "neler yaşandı" zaman çizgisi kurar.
 * Yalnızca verilen (zaten maskelenmiş) paket okunur; URL sorgu dizisi bilinçle atılır.
 */
export function buildTimeline(bundle: EvidenceBundle, options: { max?: number } = {}): Timeline {
  const max = options.max ?? 8;
  const all: TimelineItem[] = [
    ...bundle.steps.map<TimelineItem>((s) => ({
      id: s.id,
      kind: 'step',
      action: s.action,
      time: s.timestamp,
      text: s.label,
      severity: 'normal',
    })),
    ...bundle.networkErrors.map<TimelineItem>((n) => {
      const detail =
        n.status === 0
          ? (n.errorText ?? 'bağlantı kurulamadı')
          : `${n.status} döndü${n.durationMs !== undefined ? `, ${Math.round(n.durationMs)} ms` : ''}`;
      return {
        id: n.id,
        kind: 'network',
        time: n.timestamp,
        text: `${n.method} ${pathOf(n.url)}`,
        detail,
        severity: 'error',
      };
    }),
    ...(bundle.networkRequests ?? []).map<TimelineItem>((request) => ({
      id: request.id,
      kind: 'network-request',
      time: request.timestamp,
      text: `${request.method} ${pathOf(request.url)}`,
      detail: `${request.status} döndü${request.durationMs !== undefined ? `, ${Math.round(request.durationMs)} ms` : ''}`,
      severity: 'normal',
    })),
    ...bundle.consoleErrors.map<TimelineItem>((c) => ({
      id: c.id,
      kind: 'console',
      time: c.timestamp,
      text: clip(c.message, MAX_CONSOLE_CHARS),
      severity: c.level === 'warn' ? 'warn' : 'error',
    })),
  ];

  const captured = new Date(bundle.createdAt);
  const keys = all.map((i) => eventTime(i.time, captured));
  const sortable = keys.every(Number.isFinite);
  const order = all.map((_, idx) => idx);
  if (sortable) order.sort((a, b) => keys[a]! - keys[b]! || a - b);
  const ordered = order.map((idx) => all[idx]!);

  if (ordered.length <= max) return { items: ordered, hiddenCount: 0 };

  // Hatalar atılmaz; kalan yer en yeni olağan olaylarla doldurulur, özgün sıra korunur
  const keep = new Set<number>();
  ordered.forEach((it, idx) => {
    if (it.severity !== 'normal') keep.add(idx);
  });
  for (let idx = ordered.length - 1; idx >= 0 && keep.size < max; idx--) keep.add(idx);
  const items = ordered.filter((_, idx) => keep.has(idx));
  return { items, hiddenCount: ordered.length - items.length };
}

/** Zaman çizgisinde ayırt edilen olay türleri: her biri ayrı simge alır (renk tek başına taşımaz). */
export type TimelineEventKind =
  | 'click'
  | 'input'
  | 'navigate'
  | 'submit'
  | 'blocked'
  | 'network'
  | 'network-request'
  | 'console'
  | 'warn';

/** Süzgeç grupları: adımlar, ağ hataları, konsol (hata + uyarı). */
export type TimelineGroup = 'steps' | 'network' | 'console';

export interface TimelineEvent {
  kind: TimelineEventKind;
  group: TimelineGroup;
  /** Kısa Türkçe ad (simge ipucu ve ekran okuyucu için). */
  label: string;
}

const STEP_EVENTS: Record<UserStep['action'], { kind: TimelineEventKind; label: string }> = {
  click: { kind: 'click', label: 'Tıklama' },
  input: { kind: 'input', label: 'Giriş' },
  navigate: { kind: 'navigate', label: 'Gezinme' },
  submit: { kind: 'submit', label: 'Gönderim' },
  'sensitive-input-blocked': { kind: 'blocked', label: 'Gizli alan' },
};

export const TIMELINE_GROUP_LABELS: Record<TimelineGroup, string> = {
  steps: 'Adımlar',
  network: 'Ağ',
  console: 'Konsol',
};

/** Bir zaman çizgisi satırının olay türü; bilinmeyen/eksik adım türü güvenle "tıklama"ya düşer. */
export function describeTimelineEvent(item: TimelineItem): TimelineEvent {
  if (item.kind === 'network') return { kind: 'network', group: 'network', label: 'Ağ hatası' };
  if (item.kind === 'network-request') return { kind: 'network-request', group: 'network', label: 'Ağ isteği' };
  if (item.kind === 'console') {
    return item.severity === 'warn'
      ? { kind: 'warn', group: 'console', label: 'Konsol uyarısı' }
      : { kind: 'console', group: 'console', label: 'Konsol hatası' };
  }
  const step = (item.action ? STEP_EVENTS[item.action] : undefined) ?? STEP_EVENTS.click;
  return { ...step, group: 'steps' };
}
