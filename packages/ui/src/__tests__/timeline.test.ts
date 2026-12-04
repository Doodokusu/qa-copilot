import type { EvidenceBundle } from '@qa-copilot/core';
import { describe, expect, it } from 'vitest';
import { buildTimeline, describeTimelineEvent, type TimelineItem } from '../timeline.js';

function bundle(over: Partial<EvidenceBundle> = {}): EvidenceBundle {
  return {
    id: 'b1',
    createdAt: '2026-12-04T10:00:00.000Z',
    channel: 'web',
    environment: { platform: 'web' },
    steps: [],
    networkErrors: [],
    consoleErrors: [],
    files: [],
    noiseFilteredCount: 0,
    ...over,
  };
}

describe('buildTimeline', () => {
  it('gece yarısını geçen ve saat dilimi farklı HAR olaylarını gerçek zaman sırasına koyar', () => {
    const events = [
      { id: 'after', timestamp: '2026-12-04T00:00:00.120Z' },
      { id: 'before', timestamp: '2026-12-04T02:59:59.870+03:00' },
      { id: 'middle', timestamp: '2026-12-04T00:00:00.001Z' },
    ];
    const timeline = buildTimeline(bundle({
      networkErrors: events.map((event) => ({ ...event, method: 'GET', url: '/x', status: 500 })),
    }));
    expect(timeline.items.map((event) => event.id)).toEqual(['before', 'middle', 'after']);
  });

  it('adım, ağ ve konsol olaylarını saate göre birleştirir', () => {
    const { items } = buildTimeline(
      bundle({
        steps: [
          { id: 's1', timestamp: '14:20:03', action: 'input', label: 'Kupon girildi' },
          { id: 's2', timestamp: '14:20:06', action: 'click', label: 'Uygula tıklandı' },
        ],
        networkErrors: [{ id: 'n1', timestamp: '14:20:07', method: 'POST', url: 'https://shop.test/api/c', status: 500 }],
        consoleErrors: [{ id: 'c1', timestamp: '14:20:05', level: 'error', message: 'TypeError: x' }],
      }),
    );
    expect(items.map((i) => i.id)).toEqual(['s1', 'c1', 's2', 'n1']);
    expect(items.map((i) => i.kind)).toEqual(['step', 'console', 'step', 'network']);
  });

  it('saatler ayrıştırılamıyorsa sıralamaz: adımlar, ağ, konsol sırası korunur', () => {
    const { items } = buildTimeline(
      bundle({
        steps: [{ id: 's1', timestamp: 'dün', action: 'click', label: 'a' }],
        networkErrors: [{ id: 'n1', timestamp: 'bugün', method: 'GET', url: '/x', status: 404 }],
        consoleErrors: [{ id: 'c1', timestamp: '14:20:05', level: 'warn', message: 'm' }],
      }),
    );
    expect(items.map((i) => i.id)).toEqual(['s1', 'n1', 'c1']);
  });

  it('ağ hatasını yöntem + yol olarak yazar, sorgu dizisini atar, durumu ve süreyi ekler', () => {
    const { items } = buildTimeline(
      bundle({
        networkErrors: [
          {
            id: 'n1',
            timestamp: '14:20:07',
            method: 'POST',
            url: 'https://shop.test.internal/api/cart/coupon?token=abc&x=1',
            status: 500,
            durationMs: 412,
          },
        ],
      }),
    );
    expect(items[0]).toMatchObject({
      kind: 'network',
      severity: 'error',
      text: 'POST /api/cart/coupon',
      detail: '500 döndü, 412 ms',
    });
    expect(JSON.stringify(items)).not.toContain('token=abc');
  });

  it('durum 0 ise bağlantı hatası der ve errorText varsa onu kullanır', () => {
    const { items } = buildTimeline(
      bundle({
        networkErrors: [
          { id: 'n1', timestamp: '14:20:07', method: 'GET', url: 'https://a.test/x', status: 0, errorText: 'net::ERR_FAILED' },
          { id: 'n2', timestamp: '14:20:08', method: 'GET', url: 'https://a.test/y', status: 0 },
        ],
      }),
    );
    expect(items[0]!.detail).toBe('net::ERR_FAILED');
    expect(items[1]!.detail).toBe('bağlantı kurulamadı');
  });

  it('geçersiz adresi bozmadan kısaltır', () => {
    const { items } = buildTimeline(
      bundle({ networkErrors: [{ id: 'n1', timestamp: '14:20:07', method: 'GET', url: 'not a url', status: 502 }] }),
    );
    expect(items[0]!.text).toBe('GET not a url');
  });

  it('konsol mesajının ilk satırını 140 karaktere kısaltır; uyarıyı warn işaretler', () => {
    const long = 'E'.repeat(300);
    const { items } = buildTimeline(
      bundle({
        consoleErrors: [
          { id: 'c1', timestamp: '14:20:05', level: 'warn', message: `${long}\nikinci satır` },
        ],
      }),
    );
    expect(items[0]!.severity).toBe('warn');
    expect(items[0]!.text.length).toBeLessThanOrEqual(141);
    expect(items[0]!.text.endsWith('…')).toBe(true);
    expect(items[0]!.text).not.toContain('ikinci satır');
  });

  it('sınır aşılınca tüm hataları korur, kalan yeri en yeni adımlarla doldurur ve gizlenen sayıyı verir', () => {
    const steps = Array.from({ length: 10 }, (_, i) => ({
      id: `s${i}`,
      timestamp: `14:20:${String(10 + i).padStart(2, '0')}`,
      action: 'click' as const,
      label: `adım ${i}`,
    }));
    const { items, hiddenCount } = buildTimeline(
      bundle({
        steps,
        networkErrors: [{ id: 'n1', timestamp: '14:20:01', method: 'GET', url: '/early', status: 500 }],
      }),
      { max: 4 },
    );
    expect(items).toHaveLength(4);
    expect(items.some((i) => i.id === 'n1')).toBe(true); // erken ama hata: atılmaz
    expect(items.map((i) => i.id)).toEqual(['n1', 's7', 's8', 's9']); // özgün sıra korunur
    expect(hiddenCount).toBe(7);
  });

  it('boş pakette boş döner', () => {
    expect(buildTimeline(bundle())).toEqual({ items: [], hiddenCount: 0 });
  });
});

describe('buildTimeline: adım türü', () => {
  it('adımın türünü (action) satıra taşır; ağ/konsol satırında yoktur', () => {
    const { items } = buildTimeline(
      bundle({
        steps: [{ id: 's1', timestamp: '14:20:03', action: 'input', label: 'x' }],
        networkErrors: [{ id: 'n1', timestamp: '14:20:07', method: 'GET', url: '/x', status: 500 }],
      }),
    );
    expect(items.find((i) => i.id === 's1')?.action).toBe('input');
    expect(items.find((i) => i.id === 'n1')?.action).toBeUndefined();
  });
});

describe('describeTimelineEvent', () => {
  const base = { id: 'i', time: '10:00:00', text: 't', severity: 'normal' } as const;
  const item = (over: Partial<TimelineItem>): TimelineItem => ({ ...base, kind: 'step', ...over });

  it('her adım türü kendi olay türünü ve "Adımlar" grubunu alır', () => {
    expect(describeTimelineEvent(item({ action: 'click' }))).toMatchObject({ kind: 'click', group: 'steps', label: 'Tıklama' });
    expect(describeTimelineEvent(item({ action: 'input' }))).toMatchObject({ kind: 'input', group: 'steps' });
    expect(describeTimelineEvent(item({ action: 'navigate' }))).toMatchObject({ kind: 'navigate', group: 'steps' });
    expect(describeTimelineEvent(item({ action: 'submit' }))).toMatchObject({ kind: 'submit', group: 'steps' });
    expect(describeTimelineEvent(item({ action: 'sensitive-input-blocked' }))).toMatchObject({
      kind: 'blocked',
      group: 'steps',
      label: 'Gizli alan',
    });
  });

  it('adım türü yoksa ya da bilinmiyorsa tıklamaya düşer', () => {
    expect(describeTimelineEvent(item({}))).toMatchObject({ kind: 'click', group: 'steps' });
    expect(describeTimelineEvent(item({ action: 'zzz' as never }))).toMatchObject({ kind: 'click' });
  });

  it('ağ hatası, konsol hatası ve konsol uyarısı ayrı olay türleridir', () => {
    expect(describeTimelineEvent(item({ kind: 'network', severity: 'error' }))).toMatchObject({ kind: 'network', group: 'network' });
    expect(describeTimelineEvent(item({ kind: 'console', severity: 'error' }))).toMatchObject({ kind: 'console', group: 'console' });
    expect(describeTimelineEvent(item({ kind: 'console', severity: 'warn' }))).toMatchObject({ kind: 'warn', group: 'console' });
  });
});
