import type { EvidenceBundle, TeamConfig } from '@qa-copilot/core';
import type { LlmProviderId } from '@qa-copilot/llm-adapters';

export interface LiveSessionSnapshot {
  recording: boolean;
  tabTitle?: string;
  tabUrl?: string;
  stepsCount: number;
  errorsCount: number;
  noiseFilteredCount: number;
  startedAt?: string;
}

/**
 * HostBridge — Mimari Sınır Sözleşmesi
 *
 * Neden var?
 * packages/ui hiçbir zaman doğrudan chrome.* API'si çağırmaz.
 * - apps/web: WebHostBridge (Clipboard API, File download, localStorage) sağlar.
 * - apps/extension: ExtensionHostBridge (chrome.tabs, chrome.scripting, chrome.storage) sağlar.
 * Böylece tek bir React UI her iki platformda birebir çalışır.
 */
export interface HostBridge {
  readonly mode: 'web' | 'extension';
  copyText(text: string): Promise<boolean>;
  downloadBinary(filename: string, bytes: Uint8Array, mimeType: string): void;
  loadPreferences(): UiPreferences;
  savePreferences(prefs: UiPreferences): void;

  // Canlı Web Kayıt Köprüsü (Extension modunda aktiftir)
  getSessionState?(): Promise<LiveSessionSnapshot>;
  startSession?(): Promise<LiveSessionSnapshot>;
  stopSession?(): Promise<LiveSessionSnapshot>;
  captureBugNow?(): Promise<EvidenceBundle | null>;
  subscribeSessionUpdates?(listener: (snapshot: LiveSessionSnapshot) => void): () => void;
  subscribeBugCaptured?(listener: (bundle: EvidenceBundle) => void): () => void;

  loadTeamConfig?(): TeamConfig | null;
  saveTeamConfig?(config: TeamConfig): void;
}

export interface UiPreferences {
  theme: 'light' | 'dark';
  outputFormat: 'wiki-markup' | 'markdown';
  llmProvider: LlmProviderId;
  llmEndpoint: string;
  llmModel: string;
  enableTckn: boolean;
  enableIban: boolean;
  enableCreditCard: boolean;
  enableJwt: boolean;
}

export const DEFAULT_UI_PREFERENCES: UiPreferences = {
  theme: 'light',
  outputFormat: 'wiki-markup',
  llmProvider: 'mock',
  llmEndpoint: '',
  llmModel: '',
  enableTckn: true,
  enableIban: true,
  enableCreditCard: true,
  enableJwt: true,
};
