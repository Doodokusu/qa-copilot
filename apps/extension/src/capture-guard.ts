import type { ConsoleError, NetworkError, UserStep } from '@qa-copilot/core';

export interface InputFieldMeta {
  type?: string | undefined;
  autocomplete?: string | undefined;
  name?: string | undefined;
  id?: string | undefined;
  placeholder?: string | undefined;
  ariaLabel?: string | undefined;
  dataSensitive?: boolean | undefined;
}

const SENSITIVE_AUTOCOMPLETE_RE = /(?:password|cc-|one-time-code)/i;
const SENSITIVE_ATTR_RE =
  /(?:password|passwd|pwd|sifre|şifre|cvv|cvc|pin|otp|secret|tckn|tc_?kimlik|iban|card.?num|kart.?no)/i;

/**
 * Kayıt Anı Blokajı (Zero-Tolerance Security Guard)
 *
 * AGENTS.md Bölüm 3 kuralı:
 * Content Script, <input type="password">, autocomplete="cc-*", one-time-code,
 * pin/cvv/otp/secret/tckn/iban alanlarının değerlerini ASLA okuyamaz.
 */
export function isSensitiveInput(meta: InputFieldMeta): boolean {
  if (meta.dataSensitive) return true;
  if ((meta.type ?? '').toLowerCase() === 'password') return true;
  if (meta.autocomplete && SENSITIVE_AUTOCOMPLETE_RE.test(meta.autocomplete)) return true;

  const combined = [meta.name, meta.id, meta.placeholder, meta.ariaLabel]
    .filter(Boolean)
    .join(' ');
  return SENSITIVE_ATTR_RE.test(combined);
}

/**
 * Halka Tampon (Ring Buffer): Dizi belirtilen üst sınırı aşarsa en eski kaydı atar,
 * en güncel N öğeyi korur. Orijinal diziyi mutasyona uğratmaz.
 */
export function pushRingItem<T>(items: readonly T[], nextItem: T, maxSize: number): T[] {
  const next = [...items, nextItem];
  if (next.length <= maxSize) return next;
  return next.slice(next.length - maxSize);
}

export interface ExtensionSessionData {
  recording: boolean;
  tabId?: number;
  tabTitle?: string;
  tabUrl?: string;
  startedAt?: string;
  steps: UserStep[];
  networkErrors: NetworkError[];
  consoleErrors: ConsoleError[];
  noiseFilteredCount: number;
}

export const DEFAULT_SESSION_DATA: ExtensionSessionData = {
  recording: false,
  steps: [],
  networkErrors: [],
  consoleErrors: [],
  noiseFilteredCount: 0,
};

export const MAX_RING_STEPS = 50;
export const MAX_RING_ERRORS = 30;
