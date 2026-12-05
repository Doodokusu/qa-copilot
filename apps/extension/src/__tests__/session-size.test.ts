import { describe, expect, it } from 'vitest';
import {
  CAPTURED_BODY_LIMIT_CHARS,
  CORRELATION_HEADER_NAMES,
  DEFAULT_CAPTURE_SETTINGS,
  MAX_CORRELATION_VALUE_CHARS,
  type ConsoleError,
  type NetworkError,
  type UserStep,
} from '@qa-copilot/core';
import { DEFAULT_SESSION_DATA, pushRingItem, type ExtensionSessionData } from '../capture-guard.js';

/**
 * Oturum durumu tek anahtar olarak chrome.storage.session'a yazılır ve her olayda yeniden yazılır. Kota aşılırsa
 * `set` reddedilir ve PUSH_* olayı sessizce düşer (background.ts: fire-and-forget). Bu test, halka tamponları
 * dolu EN KÖTÜ durumun kotanın altında kaldığını korur. sidePanel API'si Chrome 114+ ister; storage.session
 * kotası 112'den beri 10 MB, ama güvenli taraf için varsayılan ayarlarda eski 1 MB kotasının altında kalınır.
 */
const QUOTA_BYTES = 10 * 1024 * 1024;
const LEGACY_QUOTA_BYTES = 1024 * 1024;

const sizeOf = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).length;

function worstNetworkError(i: number): NetworkError {
  const headers: Record<string, string> = {};
  for (let h = 0; h < 30; h++) headers[`x-custom-header-${h}`.padEnd(40, 'n')] = 'v'.repeat(200); // sanitizeHeaders üst sınırı
  const corr: Record<string, string> = {};
  for (const name of CORRELATION_HEADER_NAMES) corr[name] = 'c'.repeat(MAX_CORRELATION_VALUE_CHARS);
  return {
    id: `net-${i}-${'x'.repeat(24)}`,
    timestamp: new Date().toISOString(),
    method: 'POST',
    url: `https://api.kurum.com/${'p'.repeat(2000)}`,
    status: 500,
    durationMs: 1234,
    requestHeaders: headers,
    requestBody: 'b'.repeat(CAPTURED_BODY_LIMIT_CHARS),
    responseBody: 'r'.repeat(CAPTURED_BODY_LIMIT_CHARS),
    responseHeaders: corr,
  };
}

function fullSession(ringSteps: number, ringErrors: number): ExtensionSessionData {
  let networkErrors: NetworkError[] = [];
  let consoleErrors: ConsoleError[] = [];
  let steps: UserStep[] = [];
  for (let i = 0; i < ringErrors; i++) {
    networkErrors = pushRingItem(networkErrors, worstNetworkError(i), ringErrors);
    consoleErrors = pushRingItem(
      consoleErrors,
      { id: `con-${i}`, timestamp: new Date().toISOString(), level: 'error', message: 'm'.repeat(600), stack: 's'.repeat(2000) },
      ringErrors,
    );
  }
  for (let i = 0; i < ringSteps; i++) {
    steps = pushRingItem(
      steps,
      { id: `step-${i}`, timestamp: new Date().toISOString(), action: 'click', label: 'l'.repeat(200), url: `https://a.test/${'u'.repeat(500)}` },
      ringSteps,
    );
  }
  return { ...DEFAULT_SESSION_DATA, recording: true, steps, networkErrors, consoleErrors, tabUrl: 'https://a.test/', tabTitle: 't'.repeat(200) };
}

describe('chrome.storage.session — oturum boyutu (korelasyon başlıkları dahil en kötü durum)', () => {
  it('varsayılan halka tamponları dolu en kötü oturum eski 1 MB kotanın altında kalır', () => {
    const s = fullSession(DEFAULT_CAPTURE_SETTINGS.ringBufferSteps, DEFAULT_CAPTURE_SETTINGS.ringBufferErrors);
    expect(sizeOf(s)).toBeLessThan(LEGACY_QUOTA_BYTES);
  });

  it('izin verilen en büyük tamponlarda (500 adım, 200 hata) 10 MB kotanın yarısını aşmaz', () => {
    const s = fullSession(500, 200);
    expect(sizeOf(s)).toBeLessThan(QUOTA_BYTES / 2);
  });

  it('korelasyon başlıkları hata başına sınırlıdır (8 ad × 128 karakter)', () => {
    const e = worstNetworkError(0);
    expect(sizeOf(e.responseHeaders)).toBeLessThan(2 * 1024);
  });
});
