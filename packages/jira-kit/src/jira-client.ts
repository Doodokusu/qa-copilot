import type { JiraTarget } from '@qa-copilot/core';
import {
  JiraIssueTypeNotFoundError,
  parseCreateMetaDc9,
  parseCreateMetaLegacy8,
  type RawCreateMetaField,
} from './createmeta-parser.js';
import {
  JiraIssueTypeSummarySchema,
  JiraProjectSummarySchema,
  JiraSubmissionResultSchema,
  type JiraAttachmentInput,
  type JiraIssueTypeSummary,
  type JiraProjectSummary,
  type JiraCreateMetaSnapshot,
  type JiraIssueLinkInput,
  type JiraSubmissionPayload,
  type JiraSubmissionResult,
} from './schemas.js';
import { foldProjectSearchText, projectMatchesFoldedQuery } from './project-search.js';

export { JiraIssueTypeNotFoundError };

export type JiraFetchLike = typeof fetch;

export interface JiraClientConfig {
  target: JiraTarget;
  baseUrl: string;
  pat: string; // Data Center: PAT | Cloud: API Token
  email?: string | undefined; // Jira Cloud Basic Auth için zorunlu
  fetchImpl?: JiraFetchLike | undefined;
  /** Her istek için zaman aşımı (varsayılan 30 sn). */
  timeoutMs?: number | undefined;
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
/** Çok büyük kurulumlarda panel donmasın diye üst proje sınırı (sıralamadan sonra uygulanır). */
const MAX_PROJECTS = 10_000;

/** Kayıt tipi tercih sırası: istenen ad, sonra yaygın hata tipleri (TR/EN), sonra ilk alt görev olmayan tip. */
const DEFAULT_ISSUE_TYPE_NAMES = ['bug', 'hata', 'defect', 'kusur'];

export function pickDefaultIssueType(
  types: readonly JiraIssueTypeSummary[],
  preferred?: string,
): JiraIssueTypeSummary | undefined {
  const usable = types.filter((t) => !t.subtask);
  const byName = (n: string) => usable.find((t) => t.name.trim().toLowerCase() === n.trim().toLowerCase());
  if (preferred?.trim()) {
    const hit = byName(preferred);
    if (hit) return hit;
  }
  for (const n of DEFAULT_ISSUE_TYPE_NAMES) {
    const hit = byName(n);
    if (hit) return hit;
  }
  return usable[0];
}

/**
 * Jira'nın 400 yanıtını okunur tek mesaja çevirir. `fieldLabels` verilirse alan kimliği yerine
 * görünen ad kullanılır (ör. customfield_10301 -> "Test Ortamı").
 */
export function describeJiraFieldErrors(
  fieldErrors: Record<string, string>,
  fieldLabels: Record<string, string> = {},
): string {
  const parts = Object.entries(fieldErrors).map(([id, msg]) => {
    const label = fieldLabels[id];
    return `${label ? `${label} (${id})` : id}: ${msg}`;
  });
  return `Jira kaydı kabul etmedi. ${parts.join(' | ')}`;
}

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
 * Jira Data Center REST API v2 & Jira Cloud REST API v3 İstemcisi.
 *
 * Özellikler:
 * - Authorization: Bearer <PAT> (Data Center) / Basic <email:token> (Cloud — e-posta zorunlu)
 * - createmeta DC 9.x / Cloud v3 (issuetypes + fields sayfalamalı) + DC 8.x otomatik fallback
 * - 3 fazlı idempotent aktarım: Issue -> Attachments (X-Atlassian-Token: no-check) -> IssueLinks
 * - Kısmi hata durumunda yeni kayıt açmadan yalnızca başarısız ek/link tekrar denemesi
 * - HTTP 400 sunucu alan hatalarını (ScriptRunner dahil) alan bazlı ayrıştırma
 */
export class JiraRestClient {
  private readonly baseUrl: string;
  private readonly apiBase: '/rest/api/2' | '/rest/api/3';
  private readonly fetchImpl: JiraFetchLike;
  private readonly authHeader: string;

  constructor(private readonly cfg: JiraClientConfig) {
    this.baseUrl = cfg.baseUrl.replace(/\/+$/, '');
    this.apiBase = cfg.target === 'cloud' ? '/rest/api/3' : '/rest/api/2';
    const baseFetch = cfg.fetchImpl ?? fetch;
    const timeoutMs = cfg.timeoutMs ?? 30_000;
    // Her istek zaman aşımına bağlıdır ve tarayıcı oturum çerezlerini (JSESSIONID/XSRF) karıştırmaz;
    // dışarıdan sinyal/credentials verilmişse o korunur.
    this.fetchImpl = (input, init) =>
      baseFetch(input, {
        credentials: 'omit',
        ...init,
        signal: init?.signal ?? AbortSignal.timeout(timeoutMs),
      });
    if (cfg.target === 'cloud') {
      const email = cfg.email?.trim();
      if (!email) {
        throw new Error('Jira Cloud bağlantısı için e-posta adresi zorunludur (Basic Auth).');
      }
      this.authHeader = `Basic ${encodeBasicAuth(email, cfg.pat)}`;
    } else {
      this.authHeader = `Bearer ${cfg.pat}`;
    }
  }

  private jsonHeaders(): Record<string, string> {
    return {
      Authorization: this.authHeader,
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'X-Atlassian-Token': 'no-check',
    };
  }

  async verifyConnection(): Promise<JiraUserIdentity> {
    const res = await this.fetchImpl(`${this.baseUrl}${this.apiBase}/myself`, {
      method: 'GET',
      headers: this.jsonHeaders(),
    });
    if (!res.ok) {
      throw new Error(`Jira bağlantı hatası (HTTP ${res.status}). PAT ve sunucu adresini kontrol edin.`);
    }
    const data = (await res.json()) as {
      displayName?: string;
      name?: string;
      emailAddress?: string;
      accountId?: string;
    };
    return {
      displayName: data.displayName ?? data.name ?? 'Jira Kullanıcısı',
      username: data.name ?? data.emailAddress ?? data.accountId ?? 'unknown',
    };
  }

  /** Kullanıcının görebildiği projeler (anahtara göre sıralı; isteğe bağlı query ile daraltılabilir). */
  async listProjects(query?: string): Promise<JiraProjectSummary[]> {
    const out: JiraProjectSummary[] = [];
    const trimmedQuery = query?.trim();
    if (this.cfg.target === 'cloud') {
      let startAt = 0;
      const queryParam = trimmedQuery ? `&query=${encodeURIComponent(trimmedQuery)}` : '';
      for (let page = 0; page < 200 && out.length < MAX_PROJECTS; page++) {
        const res = await this.fetchImpl(
          `${this.baseUrl}/rest/api/3/project/search?startAt=${startAt}&maxResults=50&orderBy=key${queryParam}`,
          { method: 'GET', headers: this.jsonHeaders() },
        );
        if (!res.ok) throw new Error(`Jira proje listesi alınamadı (HTTP ${res.status}).`);
        const json = (await res.json()) as { values?: Array<{ key?: string; name?: string }>; isLast?: boolean };
        const batch = json.values ?? [];
        for (const p of batch) if (p.key) out.push({ key: p.key, name: p.name ?? '' });
        if (batch.length === 0 || json.isLast !== false) break;
        startAt += batch.length;
      }
    } else {
      const res = await this.fetchImpl(`${this.baseUrl}/rest/api/2/project`, {
        method: 'GET',
        headers: this.jsonHeaders(),
      });
      if (!res.ok) throw new Error(`Jira proje listesi alınamadı (HTTP ${res.status}).`);
      const json = (await res.json()) as Array<{ key?: string; name?: string }>;
      for (const p of Array.isArray(json) ? json : []) if (p.key) out.push({ key: p.key, name: p.name ?? '' });
    }
    // Türkçe/İngilizce i-varyantları katlanır: "tci" araması "TCI - Inflight" adını bulur
    const folded = trimmedQuery ? foldProjectSearchText(trimmedQuery) : '';
    const filtered = folded ? out.filter((p) => projectMatchesFoldedQuery(p, folded)) : out;
    return filtered
      .map((p) => JiraProjectSummarySchema.parse(p))
      .sort((a, b) => a.key.localeCompare(b.key))
      .slice(0, MAX_PROJECTS);
  }

  /** Projede oluşturulabilen kayıt tipleri (createmeta; DC 8.x'te proje kaydından). */
  async listIssueTypes(projectKey: string): Promise<JiraIssueTypeSummary[]> {
    const key = encodeURIComponent(projectKey);
    const toSummary = (t: { id?: string | number; name?: string; subtask?: boolean }) =>
      t.id !== undefined && t.name
        ? [JiraIssueTypeSummarySchema.parse({ id: String(t.id), name: t.name, subtask: Boolean(t.subtask) })]
        : [];

    const res = await this.fetchImpl(
      `${this.baseUrl}${this.apiBase}/issue/createmeta/${key}/issuetypes?startAt=0&maxResults=100`,
      { method: 'GET', headers: this.jsonHeaders() },
    );
    if (res.ok) {
      const json = (await res.json()) as {
        values?: Array<{ id?: string; name?: string; subtask?: boolean }>;
        issueTypes?: Array<{ id?: string; name?: string; subtask?: boolean }>;
      };
      return (json.values ?? json.issueTypes ?? []).flatMap(toSummary);
    }
    if (this.cfg.target === 'data-center' && (res.status === 404 || res.status === 405)) {
      const legacy = await this.fetchImpl(`${this.baseUrl}/rest/api/2/project/${key}`, {
        method: 'GET',
        headers: this.jsonHeaders(),
      });
      if (!legacy.ok) throw new Error(`"${projectKey}" projesi okunamadı (HTTP ${legacy.status}).`);
      const json = (await legacy.json()) as { issueTypes?: Array<{ id?: string; name?: string; subtask?: boolean }> };
      return (json.issueTypes ?? []).flatMap(toSummary);
    }
    if (res.status === 404) throw new Error(`"${projectKey}" projesi bulunamadı ya da erişim yetkin yok.`);
    throw new Error(`"${projectKey}" kayıt tipleri alınamadı (HTTP ${res.status}).`);
  }

  /** Jira DC 9.x / Cloud v3 createmeta/{projectKey}/issuetypes (sayfalamalı) + DC 8.x otomatik fallback */
  async fetchCreateMeta(projectKey: string, issueTypeName = 'Bug'): Promise<JiraCreateMetaSnapshot> {
    const allIssueTypes: Array<{ id?: string; name?: string }> = [];
    let typeStartAt = 0;
    const typeMaxResults = 50;

    for (let page = 0; page < 10; page++) {
      const typesUrl = `${this.baseUrl}${this.apiBase}/issue/createmeta/${encodeURIComponent(projectKey)}/issuetypes?startAt=${typeStartAt}&maxResults=${typeMaxResults}`;
      const typesRes = await this.fetchImpl(typesUrl, { method: 'GET', headers: this.jsonHeaders() });

      // DC 8.x fallback yalnızca Data Center hedefinde ve ilk sayfada 404/405 alınırsa devreye girer
      if (
        page === 0 &&
        this.cfg.target === 'data-center' &&
        (typesRes.status === 404 || typesRes.status === 405)
      ) {
        const legacyUrl = `${this.baseUrl}/rest/api/2/issue/createmeta?projectKeys=${encodeURIComponent(projectKey)}&expand=projects.issuetypes.fields`;
        const legacyRes = await this.fetchImpl(legacyUrl, { method: 'GET', headers: this.jsonHeaders() });
        if (!legacyRes.ok) {
          throw new Error(`Jira createmeta (8.x fallback) başarısız: HTTP ${legacyRes.status}`);
        }
        const legacyJson = (await legacyRes.json()) as Parameters<typeof parseCreateMetaLegacy8>[2];
        return parseCreateMetaLegacy8(projectKey, issueTypeName, legacyJson);
      }

      if (!typesRes.ok) {
        const label = this.cfg.target === 'cloud' ? 'Cloud v3' : '9.x';
        throw new Error(`Jira createmeta (${label}) başarısız: HTTP ${typesRes.status}`);
      }

      const pageJson = (await typesRes.json()) as {
        values?: Array<{ id?: string; name?: string }>;
        issueTypes?: Array<{ id?: string; name?: string }>;
        isLast?: boolean;
        total?: number;
      };
      const batch = pageJson.values ?? pageJson.issueTypes ?? [];
      allIssueTypes.push(...batch);

      if (batch.length === 0) break;
      if (pageJson.isLast === true) break;
      typeStartAt += batch.length;
      if (typeof pageJson.total === 'number' && typeStartAt >= pageJson.total) break;
      if (pageJson.isLast === undefined && typeof pageJson.total !== 'number' && batch.length < typeMaxResults) {
        break;
      }
    }

    const availableIssueTypes = Array.from(
      new Set(
        allIssueTypes
          .map((t) => t.name?.trim())
          .filter((n): n is string => Boolean(n)),
      ),
    );
    const normalizedTarget = issueTypeName.trim().toLowerCase();
    const foundType = allIssueTypes.find(
      (t) => t.name?.trim().toLowerCase() === normalizedTarget,
    );

    if (!foundType?.id) {
      throw new JiraIssueTypeNotFoundError(projectKey, issueTypeName, availableIssueTypes);
    }

    const allFields: RawCreateMetaField[] = [];
    let startAt = 0;
    const maxResults = 100;

    for (let page = 0; page < 10; page++) {
      const fieldsUrl = `${this.baseUrl}${this.apiBase}/issue/createmeta/${encodeURIComponent(projectKey)}/issuetypes/${encodeURIComponent(foundType.id)}?startAt=${startAt}&maxResults=${maxResults}`;
      const fieldsRes = await this.fetchImpl(fieldsUrl, { method: 'GET', headers: this.jsonHeaders() });
      if (!fieldsRes.ok) {
        throw new Error(`Jira alan şeması okunamadı: HTTP ${fieldsRes.status}`);
      }
      const pageJson = (await fieldsRes.json()) as {
        values?: RawCreateMetaField[];
        fields?: RawCreateMetaField[];
        isLast?: boolean;
        total?: number;
      };
      const batch = pageJson.values ?? pageJson.fields ?? [];
      allFields.push(...batch);
      if (batch.length === 0) break;
      if (pageJson.isLast === true) break;
      startAt += batch.length;
      if (typeof pageJson.total === 'number' && startAt >= pageJson.total) break;
      if (pageJson.isLast === undefined && typeof pageJson.total !== 'number' && batch.length < maxResults) {
        break;
      }
    }

    return parseCreateMetaDc9(projectKey, foundType.id, foundType.name ?? issueTypeName, allFields, {
      apiFlavor: this.cfg.target === 'cloud' ? 'cloud-v3' : 'dc-9x',
      availableIssueTypes,
    });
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
      const found = await this.findIssueByLabel(payload.projectKey, label);
      if (found.kind === 'found') {
        return this.retryArtifacts(found.key, payload.attachments, payload.issueLinks);
      }
    }
    return this.createAndAttach(payload, label);
  }

  private async createAndAttach(
    payload: JiraSubmissionPayload,
    label: string | undefined,
    labelsStripped = false,
  ): Promise<JiraSubmissionResult> {
    const body = label ? withLabel(payload.issueBody, label) : payload.issueBody;

    let createRes: Response;
    try {
      createRes = await this.fetchImpl(`${this.baseUrl}${this.apiBase}/issue`, {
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
        } else if (fieldErrors) {
          // Yalnızca alan hataları geldiyse "HTTP 400" yerine Jira'nın kendi açıklaması gösterilir
          errorMessage = describeJiraFieldErrors(fieldErrors);
        }
      } catch {
        // JSON gövde yoksa genel mesaj korunur
      }

      // `labels` oluşturma ekranında yoksa tüm labels alanını temizleyip tek seferlik yeniden dene
      if (
        !labelsStripped &&
        createRes.status === 400 &&
        fieldErrors &&
        'labels' in fieldErrors &&
        'labels' in body.fields
      ) {
        const retryFields = { ...payload.issueBody.fields };
        delete retryFields.labels;
        const retryPayload: JiraSubmissionPayload = {
          ...payload,
          issueBody: { fields: retryFields },
        };
        const retryResult = await this.createAndAttach(retryPayload, undefined, true);
        const warning =
          'Jira oluşturma ekranı "labels" alanına izin vermediği için etiketler çıkarılarak kayıt yeniden denendi.';
        return JiraSubmissionResultSchema.parse({
          ...retryResult,
          warnings: [...(retryResult.warnings ?? []), warning],
        });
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

    const found = await this.findIssueByLabel(payload.projectKey, label);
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

  /**
   * Proje kapsamlı `project = "…" AND labels = "qacp-…"` JQL araması;
   * proje anahtarı ve etiket yalnızca güvenli karakterler içerdiğinden JQL enjeksiyonu yoktur.
   */
  private async findIssueByLabel(
    projectKey: string,
    label: string,
  ): Promise<{ kind: 'found'; key: string } | { kind: 'none' } | { kind: 'error' }> {
    try {
      const safeProjectKey = projectKey.replace(/[^A-Za-z0-9_]/g, '');
      const safeLabel = label.replace(/[^A-Za-z0-9_.-]/g, '');
      const rawJql = safeProjectKey
        ? `project = "${safeProjectKey}" AND labels = "${safeLabel}" ORDER BY created ASC`
        : `labels = "${safeLabel}" ORDER BY created ASC`;
      const jql = encodeURIComponent(rawJql);

      let res: Response;
      if (this.cfg.target === 'cloud') {
        res = await this.fetchImpl(
          `${this.baseUrl}/rest/api/3/search/jql?jql=${jql}&maxResults=1&fields=key`,
          { method: 'GET', headers: this.jsonHeaders() },
        );
        if (res.status === 404 || res.status === 405) {
          res = await this.fetchImpl(
            `${this.baseUrl}/rest/api/3/search?jql=${jql}&maxResults=1&fields=key`,
            { method: 'GET', headers: this.jsonHeaders() },
          );
        }
      } else {
        res = await this.fetchImpl(
          `${this.baseUrl}/rest/api/2/search?jql=${jql}&fields=key&maxResults=1`,
          { method: 'GET', headers: this.jsonHeaders() },
        );
      }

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
        `${this.baseUrl}${this.apiBase}/issue/${encodeURIComponent(issueKey)}?fields=attachment,issuelinks`,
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
          `${this.baseUrl}${this.apiBase}/issue/${encodeURIComponent(issueKey)}/attachments`,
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

        const res = await this.fetchImpl(`${this.baseUrl}${this.apiBase}/issueLink`, {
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
