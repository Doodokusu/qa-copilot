import { TeamConfigSchema, interpretGatewayResponse, type TeamConfig } from '@qa-copilot/core';
import {
  JiraCreateMetaSnapshotSchema,
  JiraIssueTypeSummarySchema,
  JiraProjectSummarySchema,
  JiraRestClient,
  JiraSubmissionResultSchema,
  type JiraAttachmentInput,
  type JiraCreateMetaSnapshot,
  type JiraIssueLinkInput,
  type JiraIssueTypeSummary,
  type JiraProjectSummary,
  type JiraSubmissionPayload,
  type JiraSubmissionResult,
  type JiraUserIdentity,
} from '@qa-copilot/jira-kit';
import { runLlmConnectionTest, runLlmDraftGeneration, runLlmSessionSummary } from '@qa-copilot/ui/llm-runtime';
import {
  sanitizePreferences,
  type HostBridge,
  type JiraConnectionSettings,
  type JiraHostBridge,
  type LlmGenerateDraftRequest,
  type LlmGenerateDraftResponse,
  type LlmHostBridge,
  type LlmSummarizeSessionRequest,
  type LlmSummarizeSessionResponse,
  type LlmTestConnectionRequest,
  type LlmTestConnectionResponse,
  type UiPreferences,
} from '@qa-copilot/ui';

const PREFS_STORAGE_KEY = 'qa-copilot:ui-prefs:v1';
const TEAM_CONFIG_STORAGE_KEY = 'qa-copilot:team-config:v1';

async function callGatewayJson<T>(
  gatewayUrl: string,
  path: string,
  pat: string,
  body: Record<string, unknown>,
  allowStructuredStatuses: readonly number[] = [],
): Promise<T> {
  const base = gatewayUrl.replace(/\/+$/, '');
  const res = await fetch(`${base}${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Jira-Pat': pat,
    },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return interpretGatewayResponse<T>(res, data, allowStructuredStatuses, 'Gateway isteği başarısız');
}

function createDirectJiraClient(conn: JiraConnectionSettings, pat: string): JiraRestClient {
  return new JiraRestClient({
    target: conn.target,
    baseUrl: conn.baseUrl,
    pat,
    ...(conn.email ? { email: conn.email } : {}),
  });
}

function wrapDirectNetworkError(err: unknown): Error {
  if (err instanceof TypeError) {
    return new Error(
      "Tarayıcı Jira'ya doğrudan ulaşamadı. Chrome/Edge eklentisini kullan ya da ekibinin verdiği ara sunucu adresini Ayarlar'da Gelişmiş bağlantı ayarına gir.",
    );
  }
  return err instanceof Error ? err : new Error(String(err));
}

/**
 * Standalone Web Paneli için HostBridge implementasyonu.
 * Tarayıcı Clipboard, Blob download ve localStorage kullanır; sıfır chrome.* bağımlılığı.
 * Güvenlik: Jira PAT yalnızca bellek içi (RAM) closure değişkeninde tutulur; diske/localStorage'a yazılmaz.
 */
export function createWebHostBridge(): HostBridge {
  let sessionPat: string | null = null;
  // Güvenlik: LLM API anahtarı yalnızca bellek içi (RAM) closure'da tutulur; diske/localStorage'a yazılmaz.
  let sessionLlmApiKey: string | null = null;

  function requirePat(): string {
    if (!sessionPat) {
      throw new Error("Jira PAT / API token oturumda tanımlı değil. Ayarlar'dan girin.");
    }
    return sessionPat;
  }

  const jira: JiraHostBridge = {
    async hasSessionPat(): Promise<boolean> {
      return Boolean(sessionPat);
    },

    async setSessionPat(pat: string): Promise<void> {
      const cleaned = pat.trim();
      sessionPat = cleaned.length > 0 ? cleaned : null;
    },

    async clearSessionPat(): Promise<void> {
      sessionPat = null;
    },

    async testConnection(conn: JiraConnectionSettings): Promise<JiraUserIdentity> {
      const pat = requirePat();
      const gw = conn.gatewayUrl?.trim();
      if (gw) {
        return callGatewayJson<JiraUserIdentity>(gw, '/api/v1/jira/myself', pat, {
          baseUrl: conn.baseUrl,
          target: conn.target,
          ...(conn.email ? { email: conn.email } : {}),
        });
      }
      try {
        return await createDirectJiraClient(conn, pat).verifyConnection();
      } catch (err) {
        throw wrapDirectNetworkError(err);
      }
    },

    async listProjects(conn: JiraConnectionSettings): Promise<JiraProjectSummary[]> {
      const pat = requirePat();
      const gw = conn.gatewayUrl?.trim();
      if (gw) {
        const raw = await callGatewayJson<unknown>(gw, '/api/v1/jira/projects', pat, {
          baseUrl: conn.baseUrl,
          target: conn.target,
          ...(conn.email ? { email: conn.email } : {}),
        });
        return JiraProjectSummarySchema.array().parse(raw);
      }
      try {
        return await createDirectJiraClient(conn, pat).listProjects();
      } catch (err) {
        throw wrapDirectNetworkError(err);
      }
    },

    async listIssueTypes(conn: JiraConnectionSettings, projectKey: string): Promise<JiraIssueTypeSummary[]> {
      const pat = requirePat();
      const gw = conn.gatewayUrl?.trim();
      if (gw) {
        const raw = await callGatewayJson<unknown>(gw, '/api/v1/jira/issuetypes', pat, {
          baseUrl: conn.baseUrl,
          target: conn.target,
          ...(conn.email ? { email: conn.email } : {}),
          projectKey,
        });
        return JiraIssueTypeSummarySchema.array().parse(raw);
      }
      try {
        return await createDirectJiraClient(conn, pat).listIssueTypes(projectKey);
      } catch (err) {
        throw wrapDirectNetworkError(err);
      }
    },

    async fetchCreateMeta(
      conn: JiraConnectionSettings,
      projectKey: string,
      issueTypeName: string,
    ): Promise<JiraCreateMetaSnapshot> {
      const pat = requirePat();
      const gw = conn.gatewayUrl?.trim();
      if (gw) {
        const raw = await callGatewayJson<unknown>(gw, '/api/v1/jira/createmeta', pat, {
          baseUrl: conn.baseUrl,
          target: conn.target,
          ...(conn.email ? { email: conn.email } : {}),
          projectKey,
          issueTypeName,
        });
        return JiraCreateMetaSnapshotSchema.parse(raw);
      }
      try {
        return await createDirectJiraClient(conn, pat).fetchCreateMeta(projectKey, issueTypeName);
      } catch (err) {
        throw wrapDirectNetworkError(err);
      }
    },

    async submitIssue(
      conn: JiraConnectionSettings,
      payload: JiraSubmissionPayload,
    ): Promise<JiraSubmissionResult> {
      const pat = requirePat();
      const gw = conn.gatewayUrl?.trim();
      if (gw) {
        const raw = await callGatewayJson<unknown>(
          gw,
          '/api/v1/jira/issues',
          pat,
          {
            baseUrl: conn.baseUrl,
            target: conn.target,
            ...(conn.email ? { email: conn.email } : {}),
            payload,
          },
          [400, 502],
        );
        return JiraSubmissionResultSchema.parse(raw);
      }
      try {
        return await createDirectJiraClient(conn, pat).submitIssue(payload);
      } catch (err) {
        throw wrapDirectNetworkError(err);
      }
    },

    async retryArtifacts(
      conn: JiraConnectionSettings,
      issueKey: string,
      attachments: JiraAttachmentInput[],
      issueLinks: JiraIssueLinkInput[],
    ): Promise<JiraSubmissionResult> {
      const pat = requirePat();
      const gw = conn.gatewayUrl?.trim();
      if (gw) {
        const raw = await callGatewayJson<unknown>(
          gw,
          '/api/v1/jira/retry-artifacts',
          pat,
          {
            baseUrl: conn.baseUrl,
            target: conn.target,
            ...(conn.email ? { email: conn.email } : {}),
            issueKey,
            attachments,
            issueLinks,
          },
          [400, 502],
        );
        return JiraSubmissionResultSchema.parse(raw);
      }
      try {
        return await createDirectJiraClient(conn, pat).retryArtifacts(
          issueKey,
          attachments,
          issueLinks,
        );
      } catch (err) {
        throw wrapDirectNetworkError(err);
      }
    },
  };

  const llm: LlmHostBridge = {
    async hasSessionApiKey(): Promise<boolean> {
      return Boolean(sessionLlmApiKey);
    },

    async setSessionApiKey(apiKey: string): Promise<void> {
      const cleaned = apiKey.trim();
      sessionLlmApiKey = cleaned.length > 0 ? cleaned : null;
    },

    async clearSessionApiKey(): Promise<void> {
      sessionLlmApiKey = null;
    },

    async generateDraft(req: LlmGenerateDraftRequest): Promise<LlmGenerateDraftResponse> {
      return runLlmDraftGeneration(req, sessionLlmApiKey);
    },

    async summarizeSession(req: LlmSummarizeSessionRequest): Promise<LlmSummarizeSessionResponse> {
      return runLlmSessionSummary(req, sessionLlmApiKey);
    },

    async testConnection(req: LlmTestConnectionRequest): Promise<LlmTestConnectionResponse> {
      return runLlmConnectionTest(req, sessionLlmApiKey);
    },
  };

  return {
    mode: 'web',
    jira,
    llm,

    async copyText(text: string): Promise<boolean> {
      try {
        if (navigator.clipboard && window.isSecureContext) {
          await navigator.clipboard.writeText(text);
          return true;
        }
      } catch {
        // Fallback aşağıda
      }
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(textarea);
      return ok;
    },

    downloadBinary(filename: string, bytes: Uint8Array, mimeType: string): void {
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      const blob = new Blob([copy], { type: mimeType });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    },

    loadPreferences(): UiPreferences {
      try {
        const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
        if (!raw) return sanitizePreferences(null);
        return sanitizePreferences(JSON.parse(raw));
      } catch {
        return sanitizePreferences(null);
      }
    },

    savePreferences(prefs: UiPreferences): void {
      try {
        window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
      } catch {
        // Private browsing storage kısıtı sessizce yoksayılır
      }
    },

    loadTeamConfig(): TeamConfig | null {
      try {
        const raw = window.localStorage.getItem(TEAM_CONFIG_STORAGE_KEY);
        if (!raw) return null;
        const parsed = TeamConfigSchema.safeParse(JSON.parse(raw));
        return parsed.success ? parsed.data : null;
      } catch {
        return null;
      }
    },

    saveTeamConfig(config: TeamConfig): void {
      // Şema-Öncelikli güvenlik: PAT/sır barındıran hiçbir config kaydedilemez
      const validated = TeamConfigSchema.parse(config);
      try {
        window.localStorage.setItem(TEAM_CONFIG_STORAGE_KEY, JSON.stringify(validated));
      } catch {
        // Yoksay
      }
    },
  };
}
