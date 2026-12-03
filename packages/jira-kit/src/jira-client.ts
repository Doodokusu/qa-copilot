import type { JiraTarget } from '@qa-copilot/core';
import {
  parseCreateMetaDc9,
  parseCreateMetaLegacy8,
  type RawCreateMetaField,
} from './createmeta-parser.js';
import {
  JiraSubmissionResultSchema,
  type JiraAttachmentInput,
  type JiraCreateMetaSnapshot,
  type JiraIssueLinkInput,
  type JiraSubmissionPayload,
  type JiraSubmissionResult,
} from './schemas.js';

export type JiraFetchLike = typeof fetch;

export interface JiraClientConfig {
  target: JiraTarget;
  baseUrl: string;
  pat: string; // Data Center: PAT | Cloud: API Token
  email?: string; // Yalnızca Jira Cloud Basic auth için
  fetchImpl?: JiraFetchLike;
}

export interface JiraUserIdentity {
  displayName: string;
  username: string;
}

function encodeBasicAuth(email: string, token: string): string {
  const raw = `${email}:${token}`;
  if (typeof btoa === 'function') return btoa(raw);
  throw new Error('Base64 kodlayıcı (btoa) bu ortamda bulunamadı.');
}

function decodeBase64ToBytes(b64: string): Uint8Array {
  const clean = b64.includes(',') ? b64.slice(b64.indexOf(',') + 1) : b64;
  if (typeof atob === 'function') {
    const bin = atob(clean);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  throw new Error('Base64 çözücü (atob) bu ortamda bulunamadı.');
}

/**
 * Jira Data Center REST API v2 (+ Cloud) İstemcisi.
 *
 * Özellikler:
 * - Authorization: Bearer <PAT> (Data Center) / Basic (Cloud)
 * - createmeta 9.x (sayfalamalı) + 8.x otomatik fallback
 * - 3 fazlı idempotent aktarım: Issue -> Attachments (X-Atlassian-Token: no-check) -> IssueLinks
 * - Kısmi hata durumunda yeni kayıt açmadan yalnızca başarısız ek/link tekrar denemesi
 * - HTTP 400 sunucu alan hatalarını (ScriptRunner dahil) alan bazlı ayrıştırma
 */
export class JiraRestClient {
  private readonly baseUrl: string;
  private readonly fetchImpl: JiraFetchLike;
  private readonly authHeader: string;

  constructor(private readonly cfg: JiraClientConfig) {
    this.baseUrl = cfg.baseUrl.replace(/\/+$/, '');
    this.fetchImpl = cfg.fetchImpl ?? fetch;
    this.authHeader =
      cfg.target === 'cloud' && cfg.email
        ? `Basic ${encodeBasicAuth(cfg.email, cfg.pat)}`
        : `Bearer ${cfg.pat}`;
  }

  private jsonHeaders(): Record<string, string> {
    return {
      Authorization: this.authHeader,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
  }

  async verifyConnection(): Promise<JiraUserIdentity> {
    const res = await this.fetchImpl(`${this.baseUrl}/rest/api/2/myself`, {
      method: 'GET',
      headers: this.jsonHeaders(),
    });
    if (!res.ok) {
      throw new Error(`Jira bağlantı hatası (HTTP ${res.status}). PAT ve sunucu adresini kontrol edin.`);
    }
    const data = (await res.json()) as { displayName?: string; name?: string; emailAddress?: string };
    return {
      displayName: data.displayName ?? data.name ?? 'Jira Kullanıcısı',
      username: data.name ?? data.emailAddress ?? 'unknown',
    };
  }

  /** Jira DC 9.x createmeta/{projectKey}/issuetypes + 8.x otomatik fallback */
  async fetchCreateMeta(projectKey: string, issueTypeName = 'Bug'): Promise<JiraCreateMetaSnapshot> {
    const typesUrl = `${this.baseUrl}/rest/api/2/issue/createmeta/${encodeURIComponent(projectKey)}/issuetypes?startAt=0&maxResults=50`;
    const typesRes = await this.fetchImpl(typesUrl, { method: 'GET', headers: this.jsonHeaders() });

    if (typesRes.status === 404 || typesRes.status === 405) {
      const legacyUrl = `${this.baseUrl}/rest/api/2/issue/createmeta?projectKeys=${encodeURIComponent(projectKey)}&issuetypeNames=${encodeURIComponent(issueTypeName)}&expand=projects.issuetypes.fields`;
      const legacyRes = await this.fetchImpl(legacyUrl, { method: 'GET', headers: this.jsonHeaders() });
      if (!legacyRes.ok) {
        throw new Error(`Jira createmeta (8.x fallback) başarısız: HTTP ${legacyRes.status}`);
      }
      const legacyJson = (await legacyRes.json()) as Parameters<typeof parseCreateMetaLegacy8>[2];
      return parseCreateMetaLegacy8(projectKey, issueTypeName, legacyJson);
    }

    if (!typesRes.ok) {
      throw new Error(`Jira createmeta (9.x) başarısız: HTTP ${typesRes.status}`);
    }

    const typesData = (await typesRes.json()) as { values?: Array<{ id?: string; name?: string }> };
    const foundType =
      typesData.values?.find((t) => t.name?.toLowerCase() === issueTypeName.toLowerCase()) ??
      typesData.values?.[0];

    if (!foundType?.id) {
      throw new Error(`"${projectKey}" projesinde "${issueTypeName}" kayıt türü bulunamadı.`);
    }

    const allFields: RawCreateMetaField[] = [];
    let startAt = 0;
    const maxResults = 100;

    for (let page = 0; page < 10; page++) {
      const fieldsUrl = `${this.baseUrl}/rest/api/2/issue/createmeta/${encodeURIComponent(projectKey)}/issuetypes/${encodeURIComponent(foundType.id)}?startAt=${startAt}&maxResults=${maxResults}`;
      const fieldsRes = await this.fetchImpl(fieldsUrl, { method: 'GET', headers: this.jsonHeaders() });
      if (!fieldsRes.ok) {
        throw new Error(`Jira alan şeması okunamadı: HTTP ${fieldsRes.status}`);
      }
      const pageJson = (await fieldsRes.json()) as {
        values?: RawCreateMetaField[];
        isLast?: boolean;
        total?: number;
      };
      const batch = pageJson.values ?? [];
      allFields.push(...batch);
      if (pageJson.isLast || batch.length < maxResults) break;
      startAt += batch.length;
    }

    return parseCreateMetaDc9(projectKey, foundType.id, foundType.name ?? issueTypeName, allFields);
  }

  /** 3 Fazlı aktarım: Issue oluştur -> Ekleri yükle -> Kayıtları bağla */
  async submitIssue(payload: JiraSubmissionPayload): Promise<JiraSubmissionResult> {
    const createRes = await this.fetchImpl(`${this.baseUrl}/rest/api/2/issue`, {
      method: 'POST',
      headers: this.jsonHeaders(),
      body: JSON.stringify(payload.issueBody),
    });

    if (!createRes.ok) {
      let fieldErrors: Record<string, string> | undefined;
      let errorMessage = `Jira kayıt oluşturma hatası (HTTP ${createRes.status})`;
      try {
        const errBody = (await createRes.json()) as {
          errors?: Record<string, string>;
          errorMessages?: string[];
        };
        if (errBody.errors && Object.keys(errBody.errors).length > 0) {
          fieldErrors = errBody.errors;
        }
        if (errBody.errorMessages && errBody.errorMessages.length > 0) {
          errorMessage = errBody.errorMessages.join(' | ');
        }
      } catch {
        // JSON gövde yoksa genel mesaj korunur
      }

      return JiraSubmissionResultSchema.parse({
        status: 'failed',
        attachmentResults: [],
        linkResults: [],
        ...(fieldErrors ? { fieldErrors } : {}),
        errorMessage,
      });
    }

    const created = (await createRes.json()) as { key?: string };
    const issueKey = created.key;
    if (!issueKey) {
      return JiraSubmissionResultSchema.parse({
        status: 'failed',
        attachmentResults: [],
        linkResults: [],
        errorMessage: 'Jira yanıtında kayıt anahtarı (key) dönmedi.',
      });
    }

    return this.retryArtifacts(issueKey, payload.attachments, payload.issueLinks);
  }

  /**
   * Kısmi hata kurtarma: Var olan issueKey üzerine yalnızca başarısız ek ve bağlantıları gönderir
   * (mükerrer bug kaydı açmaz!).
   */
  async retryArtifacts(
    issueKey: string,
    attachments: JiraAttachmentInput[],
    issueLinks: JiraIssueLinkInput[],
  ): Promise<JiraSubmissionResult> {
    const attachmentResults: JiraSubmissionResult['attachmentResults'] = [];
    const linkResults: JiraSubmissionResult['linkResults'] = [];

    for (const att of attachments) {
      try {
        const bytes = decodeBase64ToBytes(att.base64Content);
        const copy = new Uint8Array(bytes.byteLength);
        copy.set(bytes);
        const form = new FormData();
        form.append('file', new Blob([copy], { type: att.mimeType }), att.filename);

        const res = await this.fetchImpl(
          `${this.baseUrl}/rest/api/2/issue/${encodeURIComponent(issueKey)}/attachments`,
          {
            method: 'POST',
            headers: {
              Authorization: this.authHeader,
              'X-Atlassian-Token': 'no-check',
            },
            body: form,
          },
        );
        if (res.ok) {
          attachmentResults.push({ filename: att.filename, ok: true });
        } else {
          attachmentResults.push({ filename: att.filename, ok: false, error: `HTTP ${res.status}` });
        }
      } catch (err) {
        attachmentResults.push({
          filename: att.filename,
          ok: false,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    for (const link of issueLinks) {
      try {
        const body =
          link.direction === 'inward'
            ? {
                type: { name: link.linkTypeName },
                inwardIssue: { key: issueKey },
                outwardIssue: { key: link.targetIssueKey },
              }
            : {
                type: { name: link.linkTypeName },
                inwardIssue: { key: link.targetIssueKey },
                outwardIssue: { key: issueKey },
              };

        const res = await this.fetchImpl(`${this.baseUrl}/rest/api/2/issueLink`, {
          method: 'POST',
          headers: this.jsonHeaders(),
          body: JSON.stringify(body),
        });
        if (res.ok) {
          linkResults.push({
            targetIssueKey: link.targetIssueKey,
            linkTypeName: link.linkTypeName,
            ok: true,
          });
        } else {
          linkResults.push({
            targetIssueKey: link.targetIssueKey,
            linkTypeName: link.linkTypeName,
            ok: false,
            error: `HTTP ${res.status}`,
          });
        }
      } catch (err) {
        linkResults.push({
          targetIssueKey: link.targetIssueKey,
          linkTypeName: link.linkTypeName,
          ok: false,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    const anyFailed =
      attachmentResults.some((r) => !r.ok) || linkResults.some((r) => !r.ok);

    return JiraSubmissionResultSchema.parse({
      status: anyFailed ? 'partial' : 'created',
      issueKey,
      issueUrl: `${this.baseUrl}/browse/${encodeURIComponent(issueKey)}`,
      attachmentResults,
      linkResults,
    });
  }
}
