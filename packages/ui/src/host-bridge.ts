import type { EvidenceBundle, JiraTarget, TeamConfig } from '@qa-copilot/core';
import type {
  JiraAttachmentInput,
  JiraCreateMetaSnapshot,
  JiraIssueLinkInput,
  JiraSubmissionPayload,
  JiraSubmissionResult,
  JiraUserIdentity,
} from '@qa-copilot/jira-kit';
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

export interface JiraConnectionSettings {
  target: JiraTarget;
  baseUrl: string;
  gatewayUrl?: string | undefined;
  email?: string | undefined;
}

/**
 * Jira PAT ve API işlemleri için izole köprü.
 * PAT asla team-config.json'a veya kalıcı diske yazılmaz (Web: RAM, Extension: chrome.storage.session).
 */
export interface JiraHostBridge {
  hasSessionPat(): Promise<boolean>;
  setSessionPat(pat: string): Promise<void>;
  clearSessionPat(): Promise<void>;
  testConnection(conn: JiraConnectionSettings): Promise<JiraUserIdentity>;
  fetchCreateMeta(
    conn: JiraConnectionSettings,
    projectKey: string,
    issueTypeName: string,
  ): Promise<JiraCreateMetaSnapshot>;
  submitIssue(
    conn: JiraConnectionSettings,
    payload: JiraSubmissionPayload,
  ): Promise<JiraSubmissionResult>;
  retryArtifacts(
    conn: JiraConnectionSettings,
    issueKey: string,
    attachments: JiraAttachmentInput[],
    issueLinks: JiraIssueLinkInput[],
  ): Promise<JiraSubmissionResult>;
}

/**
 * HostBridge — Mimari Sınır Sözleşmesi
 * packages/ui hiçbir zaman doğrudan chrome.* veya doğrudan harici API çağırmaz.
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

  // Ekip Yapılandırması & Opsiyonel Jira Aktarım Köprüsü
  loadTeamConfig?(): TeamConfig | null;
  saveTeamConfig?(config: TeamConfig): void;
  jira?: JiraHostBridge;
}

export interface UiPreferences {
  theme: 'light' | 'dark';
  showJiraExport: boolean;
  outputFormat: 'wiki-markup' | 'markdown';
  jiraTarget: JiraTarget;
  jiraBaseUrl: string;
  jiraGatewayUrl: string;
  jiraEmail: string;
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
  showJiraExport: true,
  outputFormat: 'wiki-markup',
  jiraTarget: 'data-center',
  jiraBaseUrl: 'https://jira.kurum.internal',
  jiraGatewayUrl: '',
  jiraEmail: '',
  llmProvider: 'mock',
  llmEndpoint: '',
  llmModel: '',
  enableTckn: true,
  enableIban: true,
  enableCreditCard: true,
  enableJwt: true,
};
