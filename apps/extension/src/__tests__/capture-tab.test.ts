import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SESSION_DATA,
  markRecordedTabClosed,
  resolveCaptureTab,
  type ExtensionSessionData,
} from '../capture-guard.js';

const tab = (id: number, url: string) => ({ id, url, active: true, windowId: 1 });

describe('resolveCaptureTab — kanıtlar yalnızca kayıtlı sekmeye aittir', () => {
  it('kayıtlı sekme açıksa onu kullanır (aktif sekme başka olsa bile)', () => {
    const recorded = tab(1, 'https://shop.test/odeme');
    const active = tab(2, 'https://mail.test/inbox');
    expect(resolveCaptureTab(1, recorded, active)).toEqual({ kind: 'recorded', tab: recorded });
  });

  it('KAYITLI SEKME KAPANDIYSA aktif sekmeye ASLA düşmez (iki sekmenin kanıtı karışmaz)', () => {
    const active = tab(2, 'https://mail.test/inbox');
    const decision = resolveCaptureTab(1, null, active);
    expect(decision).toEqual({ kind: 'recorded-closed' });
    expect(JSON.stringify(decision)).not.toContain('mail.test');
  });

  it('oturumda sekme kaydı hiç yoksa (ör. sekme kimliği alınamamış) aktif sekmeyi kullanır', () => {
    const active = tab(2, 'https://mail.test/inbox');
    expect(resolveCaptureTab(undefined, null, active)).toEqual({ kind: 'active', tab: active });
  });

  it('sekme kimliği de aktif sekme de yoksa "none" döner', () => {
    expect(resolveCaptureTab(undefined, null, null)).toEqual({ kind: 'none' });
  });
});

describe('markRecordedTabClosed — sekme kapanınca oturum güncellemesi', () => {
  const session = (over: Partial<ExtensionSessionData> = {}): ExtensionSessionData => ({
    ...DEFAULT_SESSION_DATA,
    recording: true,
    tabId: 7,
    tabUrl: 'https://shop.test/odeme',
    steps: [{ id: 's1', timestamp: '14:20:03', action: 'click', label: 'Tıklandı' }],
    ...over,
  });

  it('kapanan sekme kayıtlı olansa ekran görüntüsü sorununu "tab-closed" yapar; adımlar/hatalar korunur', () => {
    const next = markRecordedTabClosed(session(), 7);
    expect(next).not.toBeNull();
    expect(next!.screenshotIssue).toBe('tab-closed');
    expect(next!.steps).toHaveLength(1);
    expect(next!.tabUrl).toBe('https://shop.test/odeme');
  });

  it('eski "yakalama sınırlı" nedeni temizlenir: sekme yokken o neden anlamsız ve yeni ipucunu gizlerdi', () => {
    const next = markRecordedTabClosed(session({ captureLimited: 'restricted-page' }), 7);
    expect(next).not.toBeNull();
    expect(next!.captureLimited).toBeUndefined();
    expect('captureLimited' in next!).toBe(false);
    expect(next!.screenshotIssue).toBe('tab-closed');
  });

  it('başka bir sekme kapanırsa değişiklik yok (null)', () => {
    expect(markRecordedTabClosed(session(), 99)).toBeNull();
  });

  it('kayıt açık değilse değişiklik yok (null)', () => {
    expect(markRecordedTabClosed(session({ recording: false }), 7)).toBeNull();
  });

  it('zaten "tab-closed" işaretliyse tekrar yazmaz (null)', () => {
    expect(markRecordedTabClosed(session({ screenshotIssue: 'tab-closed' }), 7)).toBeNull();
  });
});
