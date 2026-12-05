import { describe, expect, it } from 'vitest';
import { buildBundleFromSession, classifyNetworkError } from '../capture-guard.js';

const capture = {
  ignoredDomains: ['analytics.test'],
  ignoredExtensions: ['.png'],
  trackedEndpoints: [] as string[],
  trackedEndpointsEnabled: false,
};
const err = (url: string, status = 500) => ({ url, method: 'GET', status });

describe('classifyNetworkError — izleme listesi dışı hata "normal kayıt" sayılmaz', () => {
  it('pozitif: filtre kapalıyken gerçek hata kaydedilir ve kayda değerdir', () => {
    expect(classifyNetworkError(err('https://api.kurum.com/v1/x'), capture)).toEqual({
      outcome: 'record',
      notable: true,
    });
  });

  it('pozitif: liste açıkken listedeki servis kaydedilir', () => {
    const c = { ...capture, trackedEndpoints: ['api.kurum.com'], trackedEndpointsEnabled: true };
    expect(classifyNetworkError(err('https://api.kurum.com/v1/x'), c).outcome).toBe('record');
  });

  it('liste açıkken listede olmayan gerçek hata "untracked" olur (normal kayıt değil), öneri için kayda değerdir', () => {
    const c = { ...capture, trackedEndpoints: ['api.kurum.com'], trackedEndpointsEnabled: true };
    expect(classifyNetworkError(err('https://odeme.baska.com/pay'), c)).toEqual({
      outcome: 'untracked',
      notable: true,
    });
  });

  it('negatif: yok sayılan alan adı ve başarılı statik dosya liste açıkken de "noise" kalır; 404 veren görsel gerçek hatadır', () => {
    const c = { ...capture, trackedEndpoints: ['api.kurum.com'], trackedEndpointsEnabled: true };
    expect(classifyNetworkError(err('https://analytics.test/c'), c)).toEqual({ outcome: 'noise', notable: false });
    const tracked = { ...c, trackedEndpoints: ['cdn.kurum.com'] };
    expect(classifyNetworkError(err('https://cdn.kurum.com/a.png', 200), tracked)).toEqual({
      outcome: 'noise',
      notable: false,
    });
    expect(classifyNetworkError(err('https://cdn.kurum.com/a.png', 404), tracked).outcome).toBe('record');
  });

  it('negatif: anahtar kapalıyken dolu liste izleme dışı sayaç üretmez', () => {
    const c = { ...capture, trackedEndpoints: ['api.kurum.com'], trackedEndpointsEnabled: false };
    expect(classifyNetworkError(err('https://odeme.baska.com/pay'), c).outcome).toBe('record');
  });
});

describe('buildBundleFromSession — izleme dışı sayaç pakete taşınır', () => {
  const input = (untrackedCount?: number) => ({
    session: { steps: [], networkErrors: [], consoleErrors: [], noiseFilteredCount: 2, ...(untrackedCount === undefined ? {} : { untrackedCount }) },
    browser: 'Chrome',
    files: [],
    now: new Date('2026-12-05T10:00:00Z'),
    idSuffix: 'x',
  });

  it('sayaç varsa pakette yer alır', () => {
    expect(buildBundleFromSession(input(4)).untrackedCount).toBe(4);
  });

  it('sayaç 0 ya da yoksa alan hiç yazılmaz', () => {
    expect('untrackedCount' in buildBundleFromSession(input(0))).toBe(false);
    expect('untrackedCount' in buildBundleFromSession(input())).toBe(false);
  });
});
