import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SESSION_DATA,
  applyRecordedTabState,
  badgeFor,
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
    expect(next!.tabContext).toBe('closed');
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
    expect(markRecordedTabClosed(session({ screenshotIssue: 'tab-closed', tabContext: 'closed' }), 7)).toBeNull();
  });
});

describe('applyRecordedTabState — kayıtlı sekmenin görünürlüğü', () => {
  const rec = (over: Partial<ExtensionSessionData> = {}): ExtensionSessionData => ({
    ...DEFAULT_SESSION_DATA,
    recording: true,
    tabId: 7,
    tabContext: 'active',
    steps: [{ id: 's1', timestamp: '14:20:03', action: 'click', label: 'Tıklandı' }],
    ...over,
  });

  it('kayıtlı sekme artık aktif değilse "background" olur; kanıtlar korunur', () => {
    const next = applyRecordedTabState(rec(), false);
    expect(next?.tabContext).toBe('background');
    expect(next?.steps).toHaveLength(1);
  });

  it('arka plandaki sekme geri aktif olunca "active" olur', () => {
    expect(applyRecordedTabState(rec({ tabContext: 'background' }), true)?.tabContext).toBe('active');
  });

  it('sekme öne dönünce önceki "background-tab" ekran görüntüsü uyarısını temizler, "capture-failed" uyarısına dokunmaz', () => {
    const cleared = applyRecordedTabState(
      rec({ tabContext: 'background', screenshotIssue: 'background-tab' }),
      true,
    );
    expect(cleared?.tabContext).toBe('active');
    expect(cleared?.screenshotIssue).toBeUndefined();

    // Negatif: izin/kısıt kaynaklı "capture-failed" sekme değişimiyle silinmez
    const preserved = applyRecordedTabState(
      rec({ tabContext: 'background', screenshotIssue: 'capture-failed' }),
      true,
    );
    expect(preserved?.tabContext).toBe('active');
    expect(preserved?.screenshotIssue).toBe('capture-failed');
  });

  it('durum değişmediyse null döner (gereksiz yayın yok)', () => {
    expect(applyRecordedTabState(rec(), true)).toBeNull();
    expect(applyRecordedTabState(rec({ tabContext: 'background' }), false)).toBeNull();
  });

  it('bağlam hiç yazılmamışsa (eski oturum) aktif sekmede "active" yazar', () => {
    const { tabContext: _omit, ...legacy } = rec();
    void _omit;
    expect(applyRecordedTabState(legacy as ExtensionSessionData, true)?.tabContext).toBe('active');
  });

  it('sekme bulunamıyorsa (null) kapanış gibi işler', () => {
    const next = applyRecordedTabState(rec({ captureLimited: 'restricted-page' }), null);
    expect(next?.tabContext).toBe('closed');
    expect(next?.screenshotIssue).toBe('tab-closed');
    expect(next?.captureLimited).toBeUndefined();
  });

  it('kayıt açık değilse ya da sekme kaydı yoksa dokunmaz', () => {
    expect(applyRecordedTabState(rec({ recording: false }), false)).toBeNull();
    const { tabId: _t, ...noTab } = rec();
    void _t;
    expect(applyRecordedTabState(noTab as ExtensionSessionData, false)).toBeNull();
  });

  it('kapalı sekme geri "active" olamaz (kapanış kalıcıdır)', () => {
    expect(applyRecordedTabState(rec({ tabContext: 'closed', screenshotIssue: 'tab-closed' }), true)).toBeNull();
  });
});

describe('badgeFor — araç çubuğu rozeti', () => {
  const base = (over: Partial<ExtensionSessionData> = {}): ExtensionSessionData => ({
    ...DEFAULT_SESSION_DATA,
    recording: true,
    ...over,
  });
  const netErr = (id: string) => ({ id, timestamp: '14:20:07', method: 'GET', url: '/x', status: 500 });

  it('kayıt yokken rozet boştur', () => {
    expect(badgeFor(base({ recording: false }))).toEqual({ text: '', tone: 'none' });
  });

  it('kayıt açık ve hata yokken yalnızca canlı işaret gösterir', () => {
    expect(badgeFor(base())).toEqual({ text: '●', tone: 'live' });
  });

  it('hata varsa sayıyı gösterir; 99\'u aşınca 99+', () => {
    expect(badgeFor(base({ networkErrors: [netErr('n1'), netErr('n2')] }))).toEqual({ text: '2', tone: 'error' });
    const many = Array.from({ length: 120 }, (_, i) => netErr(`n${i}`));
    expect(badgeFor(base({ networkErrors: many })).text).toBe('99+');
  });

  it('ağ ve konsol hataları toplanır', () => {
    const c = { id: 'c1', timestamp: '14:20:08', level: 'error' as const, message: 'm' };
    expect(badgeFor(base({ networkErrors: [netErr('n1')], consoleErrors: [c] })).text).toBe('2');
  });
});
