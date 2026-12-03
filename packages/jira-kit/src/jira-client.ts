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
  /** Her istek için zaman aşımı (varsayılan 30 sn). */
  timeoutMs?: number;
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

/** Jira etiketleri boşluk içeremez; yalnızca güvenli karakterler kalır. */
function idempotencyLabel(key: string): string {
  return `qacp-${key.replace(/[^A-Za-z0-9_.-]/g, '_').slice(0, 100)}`;
}

function withLabel(
  issueBody: JiraSubmissionPayload['issueBody'],
  label: string,
): JiraSubmissionPayload['issueBody'] {
  const existing = issueBody.fields['labels'];
  const labels = Array.isArray(existing) ? existing.filter((l): l is string => typeof l === 'string') : [];
  if (!labels.includes(label)) labels.push(label);
  return { fields: { ...issueBody.fields, labels } };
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
    const baseFetch = cfg.fetchImpl ?? fetch;
    const timeoutMs = cfg.timeoutMs ?? 30_000;
    // Her istek zaman aşımına bağlıdır; dışarıdan sinyal verilmişse o korunur
    this.fetchImpl = (input, init) => baseFetch(input, { ...init, signal: init?.signal ?? AbortSignal.timeout(timeoutMs) });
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

  /**
   * 3 Fazlı aktarım: Issue oluştur -> Ekleri yükle -> Kayıtları bağla.
   *
   * Çift issue önleme (idempotencyKey verilmişse): kayıt `qacp-<anahtar>` etiketiyle damgalanır;
   * oluşturmadan önce aynı etiketli kayıt aranır, bağlantı koparsa/belirsiz 5xx gelirse yine JQL ile
   * kurtarılır. Kontrol de yapılamazsa status=unknown döner (körlemesine tekrar denenmemeli).
   */
  async submitIssue(payload: JiraSubmissionPayload): Promise<JiraSubmissionResult> {
    const label = payload.idempotencyKey ? idempotencyLabel(payload.idempotencyKey) : undefined;

    if (label) {
      const found = await this.findIssueByLabel(label);
      if (found.kind === 'found') {
        return this.retryArtifacts(found.key, payload.attachments, payload.issueLinks);
      }
    }
    return this.createAndAttach(payload, label);
  }

  private async createAndAttach(
    payload: JiraSubmissionPayload,
    label: string | undefined,
  ): Promise<JiraSubmissionResult> {
    const body = label ? withLabel(payload.issueBody, label) : payload.issueBody;

    let createRes: Response;
    try {
      createRes = await this.fetchImpl(`${this.baseUrl}/rest/api/2/issue`, {
        method: 'POST',
        headers: this.jsonHeaders(),
        body: JSON.stringify(body),
      });
    } catch {
      return this.recoverAfterAmbiguousCreate(payload, label);
    }

    // 5xx: sunucu/proxy kaydı oluşturduktan sonra da hata dönmüş olabilir
    if (createRes.status >= 500) {
      return this.recoverAfterAmbiguousCreate(payload, label);
    }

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

      // `labels` oluşturma ekranında yoksa etiketsiz bir kez daha dene (kurtarma garantisi olmadan)
      if (label && fieldErrors && 'labels' in fieldErrors) {
        return this.createAndAttach(payload, undefined);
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

  private async recoverAfterAmbiguousCreate(
    payload: JiraSubmissionPayload,
    label: string | undefined,
  ): Promise<JiraSubmissionResult> {
    const unknown = (): JiraSubmissionResult =>
      JiraSubmissionResultSchema.parse({
        status: 'unknown',
        attachmentResults: [],
        linkResults: [],
        errorMessage:
          "Bağlantı koptu; kaydın Jira'da oluşup oluşmadığı kontrol edilemedi. Tekrar göndermeden önce Jira'da kontrol edin.",
      });

    if (!label) return unknown();

    const found = await this.findIssueByLabel(label);
    if (found.kind === 'found') {
      return this.retryArtifacts(found.key, payload.attachments, payload.issueLinks);
    }
    if (found.kind === 'none') {
      return JiraSubmissionResultSchema.parse({
        status: 'failed',
        attachmentResults: [],
        linkResults: [],
        errorMessage: 'Jira kaydı oluşturulamadı (bağlantı hatası). Güvenle tekrar deneyebilirsiniz.',
      });
    }
    return unknown();
  }

  /** `labels = "qacp-…"` JQL araması; etiket yalnızca [A-Za-z0-9_.-] içerdiğinden JQL enjeksiyonu yoktur. */
  private async findIssueByLabel(
    label: string,
  ): Promise<{ kind: 'found'; key: string } | { kind: 'none' } | { kind: 'error' }> {
    try {
      const jql = encodeURIComponent(`labels = "${label}" ORDER BY created ASC`);
      const res = await this.fetchImpl(
        `${this.baseUrl}/rest/api/2/search?jql=${jql}&fields=key&maxResults=1`,
        { method: 'GET', headers: this.jsonHeaders() },
      );
      if (!res.ok) return { kind: 'error' };
      const data = (await res.json()) as { issues?: Array<{ key?: string }> };
      const key = data.issues?.[0]?.key;
      return key ? { kind: 'found', key } : { kind: 'none' };
    } catch {
      return { kind: 'error' };
    }
  }

  /** Issue üzerindeki mevcut ek (ad+boyut) ve link (tür+hedef) bilgisi; başarısız olursa boş döner (en iyi çaba). */
  private async fetchExistingArtifacts(
    issueKey: string,
  ): Promise<{ attachments: Map<string, Set<number>>; links: Set<string> }> {
    const empty = { attachments: new Map<string, Set<number>>(), links: new Set<string>() };
    try {
      const res = await this.fetchImpl(
        `${this.baseUrl}/rest/api/2/issue/${encodeURIComponent(issueKey)}?fields=attachment,issuelinks`,
        { method: 'GET', headers: this.jsonHeaders() },
      );
      if (!res.ok) return empty;
      const data = (await res.json()) as {
        fields?: {
          attachment?: Array<{ filename?: string; size?: number }>;
          issuelinks?: Array<{
            type?: { name?: string };
            inwardIssue?: { key?: string };
            outwardIssue?: { key?: string };
          }>;
        };
      };
      for (const a of data.fields?.attachment ?? []) {
        if (!a.filename || typeof a.size !== 'number') continue;
        const sizes = empty.attachments.get(a.filename) ?? new Set<number>();
        sizes.add(a.size);
        empty.attachments.set(a.filename, sizes);
      }
      for (const l of data.fields?.issuelinks ?? []) {
        const other = l.inwardIssue?.key ?? l.outwardIssue?.key;
        if (l.type?.name && other) empty.links.add(`${l.type.name}|${other}`);
      }
      return empty;
    } catch {
      return empty;
    }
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

    const existing = await this.fetchExistingArtifacts(issueKey);

    for (const att of attachments) {
      try {
        const bytes = decodeBase64ToBytes(att.base64Content);
        // Aynı ad ve aynı boyutlu ek Jira'da zaten varsa tekrar yüklenmez (yinelenen ek yok)
        if (existing.attachments.get(att.filename)?.has(bytes.byteLength)) {
          attachmentResults.push({ filename: att.filename, ok: true });
          continue;
        }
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
      if (existing.links.has(`${link.linkTypeName}|${link.targetIssueKey}`)) {
        linkResults.push({ targetIssueKey: link.targetIssueKey, linkTypeName: link.linkTypeName, ok: true });
        continue;
      }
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
