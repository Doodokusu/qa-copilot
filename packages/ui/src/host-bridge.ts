import type { EvidenceBundle, TeamConfig } from '@qa-copilot/core';

/**
 * HostBridge — Mimari Sınır Sözleşmesi
 *
 * Neden var?
 * packages/ui hiçbir zaman doğrudan chrome.* API'si çağırmaz.
 * - apps/web: WebHostBridge (Clipboard API, File download, localStorage) sağlar.
 * - apps/extension (Dilim 3): ExtensionHostBridge (chrome.tabs, chrome.storage) sağlar.
 * Böylece tek bir React UI her iki platformda birebir çalışır.
 */
export interface HostBridge {
  readonly mode: 'web' | 'extension';
  copyText(text: string): Promise<boolean>;
  downloadBinary(filename: string, bytes: Uint8Array, mimeType: string): void;
  loadPreferences(): UiPreferences;
  savePreferences(prefs: UiPreferences): void;
  captureActiveTabScreenshot?(): Promise<string | null>;
  loadTeamConfig?(): TeamConfig | null;
  saveTeamConfig?(config: TeamConfig): void;
  getLiveEvidenceBundle?(): Promise<EvidenceBundle | null>;
}

export interface UiPreferences {
  theme: 'light' | 'dark';
  outputFormat: 'wiki-markup' | 'markdown';
  llmProvider: 'mock' | 'azure-openai' | 'vertex-ai' | 'aws-bedrock';
  enableTckn: boolean;
  enableIban: boolean;
  enableCreditCard: boolean;
  enableJwt: boolean;
}

export const DEFAULT_UI_PREFERENCES: UiPreferences = {
  theme: 'light',
  outputFormat: 'wiki-markup',
  llmProvider: 'mock',
  enableTckn: true,
  enableIban: true,
  enableCreditCard: true,
  enableJwt: true,
};
