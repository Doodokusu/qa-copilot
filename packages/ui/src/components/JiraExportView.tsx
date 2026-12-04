import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  RefreshCw,
  Send,
} from 'lucide-react';
import type {
  EvidenceBundle,
  JiraFieldValue,
  JiraProjectProfile,
} from '@qa-copilot/core';
import type { RedactionReport } from '@qa-copilot/redaction';
import {
  JiraIssueTypeNotFoundError,
  buildJiraSubmissionPayload,
  createEvidenceZip,
  stripImageMetadataFromDataUrl,
  formatJiraCloudMarkdown,
  formatJiraWikiMarkup,
  resolveJiraFields,
  validateResolvedFields,
  type FindingReport,
  type JiraAttachmentInput,
  type JiraCreateMetaSnapshot,
  type JiraIssueLinkInput,
  type JiraSubmissionResult,
} from '@qa-copilot/jira-kit';
import type { HostBridge, UiPreferences } from '../host-bridge.js';
import { DEFAULT_JIRA_PROJECT_PROFILES } from '../default-jira-profiles.js';
import { DynamicFieldInput } from './DynamicFieldInput.js';
import { StateView } from './StateView.js';

export interface JiraExportViewProps {
  bridge: HostBridge;
  prefs: UiPreferences;
  /** Güvenlik garantisi: Yalnızca maskelenmiş paket props olarak geçilir */
  sanitizedBundle: EvidenceBundle;
  redactionReport: RedactionReport;
  draft: FindingReport;
  projects?: JiraProjectProfile[] | undefined;
  onBack: () => void;
  onOpenSettings: () => void;
  onStartNew: () => void;
  onNotify: (msg: string) => void;
}

function uint8ToBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]!);
  return btoa(bin);
}

/**
 * Opsiyonel Jira Aktarım Görünümü (Zero-Confusion, 420px & 1280px uyumlu).
 * - Proje ve Bulgu Türüne göre (Fonksiyonel / Regresyon / UI-UX) dinamik zorunlu alanları gösterir.
 * - PAT bağlı değilse bile Jira Wiki Markup kopyalama tam çalışır.
 * - PAT bağlıysa 3 fazlı aktarım (Issue -> Ekler -> Linkler) ve kısmi hata kurtarma sunar.
 */
export function JiraExportView({
  bridge,
  prefs,
  sanitizedBundle,
  redactionReport,
  draft,
  projects,
  onBack,
  onOpenSettings,
  onStartNew,
  onNotify,
}: JiraExportViewProps) {
  const projectList = projects && projects.length > 0 ? projects : DEFAULT_JIRA_PROJECT_PROFILES;
  const [selectedProjectKey, setSelectedProjectKey] = useState<string>(projectList[0]!.projectKey);

  const selectedProject = useMemo(
    () => projectList.find((p) => p.projectKey === selectedProjectKey) ?? projectList[0]!,
    [projectList, selectedProjectKey],
  );

  // Mevcut bulgu kategorisine eşleşen varsayılan kuralı seç
  const [selectedRuleId, setSelectedRuleId] = useState<string>(() => {
    const match = selectedProject.findingTypeRules.find((r) => r.findingCategory === draft.findingCategory);
    return match?.id ?? selectedProject.defaultFindingRuleId ?? selectedProject.findingTypeRules[0]?.id ?? '';
  });

  useEffect(() => {
    const match = selectedProject.findingTypeRules.find((r) => r.findingCategory === draft.findingCategory);
    setSelectedRuleId(
      match?.id ?? selectedProject.defaultFindingRuleId ?? selectedProject.findingTypeRules[0]?.id ?? '',
    );
    setFieldValues({});
    setTouchedFields(new Set());
    setValidationMap({});
  }, [selectedProject, draft.findingCategory]);

  const selectedRule = useMemo(
    () => selectedProject.findingTypeRules.find((r) => r.id === selectedRuleId),
    [selectedProject, selectedRuleId],
  );

  const [hasPat, setHasPat] = useState(false);
  const [createMeta, setCreateMeta] = useState<JiraCreateMetaSnapshot | undefined>(undefined);
  const [loadingMeta, setLoadingMeta] = useState(false);
  const [metaNotice, setMetaNotice] = useState<string | null>(null);

  const [fieldValues, setFieldValues] = useState<Record<string, JiraFieldValue>>({});
  const [touchedFields, setTouchedFields] = useState<Set<string>>(() => new Set());
  const [linkValues, setLinkValues] = useState<Record<string, string>>({});
  const [validationMap, setValidationMap] = useState<Record<string, string>>({});
  const [showOptional, setShowOptional] = useState(false);
  const [showWikiPreview, setShowWikiPreview] = useState(false);

  const [attachScreenshot, setAttachScreenshot] = useState(true);
  const [attachZip, setAttachZip] = useState(true);

  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<JiraSubmissionResult | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [copiedJira, setCopiedJira] = useState(false);
  const [lastAttachments, setLastAttachments] = useState<JiraAttachmentInput[]>([]);
  const [lastLinks, setLastLinks] = useState<JiraIssueLinkInput[]>([]);

  const conn = useMemo(
    () => ({
      target: prefs.jiraTarget,
      baseUrl: prefs.jiraBaseUrl,
      ...(prefs.jiraGatewayUrl ? { gatewayUrl: prefs.jiraGatewayUrl } : {}),
      ...(prefs.jiraEmail ? { email: prefs.jiraEmail } : {}),
    }),
    [prefs.jiraTarget, prefs.jiraBaseUrl, prefs.jiraGatewayUrl, prefs.jiraEmail],
  );

  useEffect(() => {
    bridge.jira?.hasSessionPat().then(setHasPat).catch(() => setHasPat(false));
  }, [bridge]);

  const missingCloudEmail = prefs.jiraTarget === 'cloud' && !prefs.jiraEmail.trim();

  async function refreshCreateMeta() {
    if (!bridge.jira || !hasPat || !conn.baseUrl) return;
    if (missingCloudEmail) {
      setMetaNotice('Jira Cloud bağlantısı için Ayarlar bölümünden e-posta adresini gir.');
      return;
    }
    setLoadingMeta(true);
    setMetaNotice(null);
    try {
      const snap = await bridge.jira.fetchCreateMeta(
        conn,
        selectedProject.projectKey,
        selectedRule?.issueTypeOverride ?? selectedProject.defaultIssueType,
      );
      setCreateMeta(snap);
      onNotify(`${selectedProject.projectKey} canlı alan şeması güncellendi`);
    } catch (err) {
      if (err instanceof JiraIssueTypeNotFoundError) {
        setMetaNotice(err.message);
      } else if (err instanceof Error && err.message.includes('kayıt tipi bulunamadı')) {
        setMetaNotice(err.message);
      } else {
        setMetaNotice('Canlı alan listesi alınamadı; ekip profili kullanılıyor.');
      }
    } finally {
      setLoadingMeta(false);
    }
  }

  useEffect(() => {
    if (hasPat && conn.baseUrl && bridge.jira) {
      void refreshCreateMeta();
    } else {
      setCreateMeta(undefined);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasPat, selectedProject.projectKey, selectedRule?.issueTypeOverride]);

  const resolved = useMemo(
    () =>
      resolveJiraFields({
        draft,
        bundle: sanitizedBundle,
        projectProfile: selectedProject,
        findingRule: selectedRule,
        createMeta,
        currentValues: fieldValues,
        touchedFieldIds: touchedFields,
      }),
    [draft, sanitizedBundle, selectedProject, selectedRule, createMeta, fieldValues, touchedFields],
  );

  const screenshotFile = sanitizedBundle.files.find((f) => f.kind === 'screenshot' && f.dataUrl);

  function handleFieldChange(fieldId: string, nextVal: JiraFieldValue) {
    setFieldValues((prev) => ({ ...prev, [fieldId]: nextVal }));
    setTouchedFields((prev) => new Set(prev).add(fieldId));
    setValidationMap((prev) => {
      if (!prev[fieldId]) return prev;
      const next = { ...prev };
      delete next[fieldId];
      return next;
    });
  }

  async function handleCopyJiraMarkup() {
    setSubmitError(null);
    const txt =
      prefs.jiraTarget === 'cloud' ? formatJiraCloudMarkdown(draft) : formatJiraWikiMarkup(draft);
    const ok = await bridge.copyText(txt);
    if (ok) {
      setCopiedJira(true);
      window.setTimeout(() => setCopiedJira(false), 2000);
      onNotify(prefs.jiraTarget === 'cloud' ? 'Jira Cloud Markdown kopyalandı' : 'Jira Wiki Markup kopyalandı');
    } else {
      const msg = 'Panoya kopyalanamadı; aşağıdaki önizlemeden metni elle kopyalayabilirsin.';
      setSubmitError(msg);
      setShowWikiPreview(true);
      onNotify(msg);
    }
  }

  async function handleSubmitToJira() {
    if (!bridge.jira) return;
    if (missingCloudEmail) {
      const msg = 'Jira Cloud bağlantısı için Ayarlar bölümünden e-posta adresi girilmelidir.';
      setSubmitError(msg);
      onNotify(msg);
      return;
    }

    const errors = validateResolvedFields(resolved, linkValues);
    if (errors.length > 0) {
      const map: Record<string, string> = {};
      for (const e of errors) map[e.fieldId] = e.message;
      setValidationMap(map);
      // İlk eksik alana odaklan (WCAG + UX)
      const firstId = errors[0]!.fieldId.startsWith('link:')
        ? `jira-link-${errors[0]!.fieldId.slice(5)}`
        : `jira-field-${errors[0]!.fieldId}`;
      document.getElementById(firstId)?.focus();
      onNotify(`${errors.length} zorunlu alan eksik`);
      return;
    }

    const attachments: JiraAttachmentInput[] = [];
    if (attachScreenshot && screenshotFile?.dataUrl) {
      // Son kapı: Jira'ya giden görselde de metadata (EXIF/GPS) kalmaz
      const cleanDataUrl = stripImageMetadataFromDataUrl(screenshotFile.dataUrl);
      const comma = cleanDataUrl.indexOf(',');
      const base64Content = comma >= 0 ? cleanDataUrl.slice(comma + 1) : cleanDataUrl;
      attachments.push({
        id: screenshotFile.id,
        filename: screenshotFile.name,
        mimeType: screenshotFile.mimeType,
        base64Content,
        sizeBytes: screenshotFile.sizeBytes,
      });
    }
    if (attachZip) {
      const zipBytes = createEvidenceZip(sanitizedBundle, draft, redactionReport, {
        includeJiraArtifacts: true,
      });
      attachments.push({
        id: 'evidence-zip',
        filename: `qa-evidence-${selectedProject.projectKey.toLowerCase()}.zip`,
        mimeType: 'application/zip',
        base64Content: uint8ToBase64(zipBytes),
        sizeBytes: zipBytes.byteLength,
      });
    }

    const issueLinks: JiraIssueLinkInput[] = resolved.suggestedLinks
      .map((l) => ({
        targetIssueKey: (linkValues[l.label] ?? '').trim().toUpperCase(),
        linkTypeName: l.linkTypeName,
        direction: l.direction,
      }))
      .filter((l) => l.targetIssueKey.length > 0);

    const payload = buildJiraSubmissionPayload({
      target: prefs.jiraTarget,
      projectKey: selectedProject.projectKey,
      draft,
      resolved,
      findingRuleId: selectedRule?.id,
      // Aynı bulgunun tekrar gönderilmesi (çift tıklama, kopan bağlantı) yeni issue açmasın
      idempotencyKey: sanitizedBundle.id,
      attachments,
      issueLinks,
    });

    setLastAttachments(attachments);
    setLastLinks(issueLinks);
    setSubmitError(null);
    setSubmitting(true);
    try {
      const res = await bridge.jira.submitIssue(conn, payload);
      setResult(res);
      if (res.status === 'failed' && res.fieldErrors) {
        setValidationMap(res.fieldErrors);
      }
      if (res.status === 'created') {
        onNotify(`${res.issueKey} oluşturuldu`);
      } else if (res.status === 'partial') {
        onNotify(`${res.issueKey} oluşturuldu; bazı ekler yüklenemedi`);
      } else if (res.status === 'unknown') {
        onNotify('Jira yanıtı belirsiz — mükerrer kayıt açmamak için önce Jira’yı kontrol et');
      } else {
        const msg = res.errorMessage ?? 'Jira aktarımı başarısız oldu.';
        setSubmitError(msg);
        onNotify(msg);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Jira bağlantı hatası.';
      setSubmitError(msg);
      onNotify(msg);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRetryFailedArtifacts() {
    if (!bridge.jira || !result?.issueKey) return;
    const prevResult = result;
    const failedAttNames = new Set(
      prevResult.attachmentResults.filter((r) => !r.ok).map((r) => r.filename),
    );
    const failedLinkSigs = new Set(
      prevResult.linkResults
        .filter((r) => !r.ok)
        .map((r) => `${r.linkTypeName}|${r.targetIssueKey}`),
    );
    const retryAtts = lastAttachments.filter((a) => failedAttNames.has(a.filename));
    const retryLnks = lastLinks.filter((l) =>
      failedLinkSigs.has(`${l.linkTypeName}|${l.targetIssueKey}`),
    );

    setSubmitting(true);
    try {
      const retried = await bridge.jira.retryArtifacts(
        conn,
        prevResult.issueKey!,
        retryAtts,
        retryLnks,
      );
      if (retried.status === 'unknown') {
        setResult({
          ...prevResult,
          status: 'partial',
          errorMessage:
            retried.errorMessage ??
            'Ek/bağlantı tekrar denemesi belirsiz sonuçlandı; Jira kaydını kontrol et.',
        });
        onNotify('Ek aktarımı belirsiz sonuçlandı; Jira kaydını kontrol et');
        return;
      }

      // Önceden başarılı olan ek ve bağlantıları koruyarak yeni sonuçlarla birleştir
      const attMap = new Map(prevResult.attachmentResults.map((a) => [a.filename, a]));
      for (const a of retried.attachmentResults) attMap.set(a.filename, a);
      const linkMap = new Map(
        prevResult.linkResults.map((l) => [`${l.linkTypeName}|${l.targetIssueKey}`, l]),
      );
      for (const l of retried.linkResults) {
        linkMap.set(`${l.linkTypeName}|${l.targetIssueKey}`, l);
      }
      const mergedAtts = [...attMap.values()];
      const mergedLinks = [...linkMap.values()];
      const stillFailed = mergedAtts.some((a) => !a.ok) || mergedLinks.some((l) => !l.ok);

      setResult({
        status: stillFailed ? 'partial' : 'created',
        issueKey: prevResult.issueKey,
        ...(prevResult.issueUrl ? { issueUrl: prevResult.issueUrl } : {}),
        attachmentResults: mergedAtts,
        linkResults: mergedLinks,
        ...(retried.errorMessage ? { errorMessage: retried.errorMessage } : {}),
      });
      onNotify(stillFailed ? 'Bazı ek veya bağlantılar hâlâ başarısız' : 'Tüm ekler tamamlandı');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Ek tekrar denemesi başarısız oldu';
      setResult({ ...prevResult, errorMessage: msg });
      onNotify(msg);
    } finally {
      setSubmitting(false);
    }
  }

  const filledRequiredCount = resolved.visibleRequiredFields.filter((f) => {
    if (f.hasDefaultValue) return true;
    if (f.type === 'unsupported') return false;
    const v = resolved.values[f.id];
    if (v === undefined) return false;
    if (typeof v === 'string') return v.trim().length > 0;
    if (Array.isArray(v)) return v.length > 0;
    if (typeof v === 'object') return Boolean(v.parent);
    return true;
  }).length;

  const safeIssueUrl =
    result?.issueUrl && /^https?:\/\//i.test(result.issueUrl) ? result.issueUrl : undefined;

  // Belirsiz aktarım ekranı (status: 'unknown' — mükerrer bug kaydını önleyen kalıcı uyarı)
  if (result && result.status === 'unknown') {
    return (
      <div className="qc-stack" style={{ maxWidth: 600, margin: '0 auto' }}>
        <div className="qc-card qc-card-pad qc-stack" role="alert" style={{ gap: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--status-warn)', fontWeight: 600 }}>
            <AlertTriangle size={18} aria-hidden="true" />
            <span>Jira yanıtı alınamadı — kayıt oluşmuş olabilir.</span>
          </div>
          <p className="qc-row-meta" style={{ margin: 0, fontSize: 'var(--fs-sm)' }}>
            {result.errorMessage ??
              'Bağlantı koptu veya zaman aşımına uğradı. Mükerrer kayıt açmamak için önce Jira projesini kontrol et.'}
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <button
              type="button"
              className="qc-btn qc-btn-primary"
              onClick={() => setResult(null)}
            >
              Kontrol Ettim, Forma Dön
            </button>
            <button type="button" className="qc-btn" onClick={onBack}>
              <ArrowLeft size={14} /> Bulguya Dön
            </button>
            <button type="button" className="qc-btn qc-btn-ghost" onClick={onStartNew}>
              Yeni Kayıt
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Başarılı veya kısmi aktarım ekranı
  if (result && (result.status === 'created' || result.status === 'partial')) {
    return (
      <div className="qc-stack" style={{ maxWidth: 600, margin: '0 auto' }}>
        <div className="qc-card qc-card-pad qc-stack" style={{ gap: 14 }}>
          <div className="qc-safe-summary">
            <CheckCircle2 size={18} aria-hidden="true" />
            <span>
              {result.status === 'created'
                ? `${result.issueKey} Jira kaydı oluşturuldu.`
                : `${result.issueKey} oluşturuldu; bazı ek veya bağlantılar tamamlanamadı.`}
            </span>
          </div>

          {result.errorMessage && (
            <div className="qc-field-error" role="alert">
              {result.errorMessage}
            </div>
          )}

          {result.warnings && result.warnings.length > 0 && (
            <div className="qc-detail-panel" role="status" style={{ marginTop: 0 }}>
              {result.warnings.map((w, idx) => (
                <div className="qc-row-meta" key={idx}>
                  {w}
                </div>
              ))}
            </div>
          )}

          {result.attachmentResults.length > 0 && (
            <div className="qc-detail-panel" style={{ marginTop: 0 }}>
              {result.attachmentResults.map((a) => (
                <div className="qc-detail-line" key={a.filename}>
                  <span className="qc-mono">{a.filename}</span>
                  <span className={`qc-pill ${a.ok ? 'is-safe' : 'is-danger'}`}>
                    {a.ok ? 'Yüklendi' : a.error ?? 'Hata'}
                  </span>
                </div>
              ))}
            </div>
          )}

          {result.linkResults.length > 0 && (
            <div className="qc-detail-panel" style={{ marginTop: 0 }}>
              {result.linkResults.map((l) => (
                <div className="qc-detail-line" key={`${l.linkTypeName}|${l.targetIssueKey}`}>
                  <span className="qc-mono">
                    {l.linkTypeName} → {l.targetIssueKey}
                  </span>
                  <span className={`qc-pill ${l.ok ? 'is-safe' : 'is-danger'}`}>
                    {l.ok ? 'Bağlandı' : l.error ?? 'Hata'}
                  </span>
                </div>
              ))}
            </div>
          )}

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {safeIssueUrl && (
              <a
                href={safeIssueUrl}
                target="_blank"
                rel="noreferrer"
                className="qc-btn qc-btn-primary"
                style={{ textDecoration: 'none' }}
              >
                Jira&apos;da Aç <ExternalLink size={14} />
              </a>
            )}
            {result.status === 'partial' && (
              <button
                type="button"
                className="qc-btn"
                disabled={submitting}
                onClick={handleRetryFailedArtifacts}
              >
                Eksik Ekleri Tekrar Dene
              </button>
            )}
            <button type="button" className="qc-btn qc-btn-ghost" onClick={onStartNew}>
              Yeni Kayıt
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="qc-grid has-aside">
        <div className="qc-stack">
          <div>
            <h1 className="qc-page-title">Jira&apos;ya aktar</h1>
            <p className="qc-page-sub">
              {hasPat ? (
                'Proje ve bulgu türüne göre gereken alanları tamamla.'
              ) : (
                <>
                  Proje ve bulgu türünü seçip Jira biçiminde kopyala veya{' '}
                  <button type="button" className="qc-text-link" onClick={onOpenSettings}>
                    Ayarlar’dan bağlan
                  </button>
                  .
                </>
              )}
            </p>
          </div>

          {submitError && (
            <div className="qc-inline-alert is-danger" role="alert">
              <span>{submitError}</span>
              <button
                type="button"
                className="qc-link-btn"
                onClick={() => setSubmitError(null)}
                aria-label="Uyarıyı kapat"
              >
                Kapat
              </button>
            </div>
          )}

          {/* 1. Proje & Bulgu Türü Seçimi */}
          <div className="qc-card qc-card-pad qc-stack" style={{ gap: 12 }}>
            <div className="qc-two-col">
              <div>
                <label className="qc-label" htmlFor="jira-project-select">
                  Jira Projesi
                </label>
                <select
                  id="jira-project-select"
                  className="qc-select"
                  value={selectedProject.projectKey}
                  onChange={(e) => setSelectedProjectKey(e.target.value)}
                >
                  {projectList.map((p) => (
                    <option key={p.projectKey} value={p.projectKey}>
                      {p.projectKey} — {p.displayName}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="qc-label" htmlFor="jira-rule-select">
                  Bulgu Türü Kuralı
                </label>
                <select
                  id="jira-rule-select"
                  className="qc-select"
                  value={selectedRuleId}
                  onChange={(e) => {
                    setSelectedRuleId(e.target.value);
                    setValidationMap({});
                  }}
                >
                  {selectedProject.findingTypeRules.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {hasPat && (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <span className="qc-row-meta">
                  {metaNotice ?? (createMeta ? `Canlı şema yüklendi (${createMeta.fields.length} alan)` : 'Ekip profili aktif')}
                </span>
                <button
                  type="button"
                  className="qc-link-btn"
                  disabled={loadingMeta}
                  onClick={refreshCreateMeta}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
                >
                  <RefreshCw size={12} /> {loadingMeta ? 'Yenileniyor...' : 'Alanları Yenile'}
                </button>
              </div>
            )}
          </div>

          {/* 2. Zorunlu Dinamik Alanlar */}
          <div className="qc-card qc-card-pad qc-stack" style={{ gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <h2 className="qc-section-kicker" style={{ margin: 0 }}>
                Zorunlu Alanlar
              </h2>
              <span className="qc-pill qc-tabular">
                {filledRequiredCount}/{resolved.visibleRequiredFields.length} hazır
              </span>
            </div>

            {loadingMeta && !createMeta ? (
              <StateView
                variant="loading"
                title="Canlı Jira alanları yükleniyor"
                description="Proje şeması okunuyor..."
                lines={3}
              />
            ) : resolved.visibleRequiredFields.length === 0 ? (
              <StateView
                variant="empty"
                title="Ek zorunlu alan yok"
                description="Bu proje ve bulgu türü için doğrudan devam edebilirsin."
              />
            ) : (
              resolved.visibleRequiredFields.map((field) => (
                <DynamicFieldInput
                  key={field.id}
                  field={field}
                  value={resolved.values[field.id]}
                  error={validationMap[field.id]}
                  onChange={(v) => handleFieldChange(field.id, v)}
                />
              ))
            )}

            {/* 3. Progresif Çekmece: Opsiyonel Alanlar */}
            {resolved.visibleOptionalFields.length > 0 && (
              <div style={{ paddingTop: 8, borderTop: '1px solid var(--border-subtle)' }}>
                <button
                  type="button"
                  className="qc-link-btn"
                  onClick={() => setShowOptional((v) => !v)}
                >
                  {showOptional
                    ? 'Diğer alanları gizle'
                    : `Diğer alanları göster (${resolved.visibleOptionalFields.length})`}
                </button>
                {showOptional && (
                  <div className="qc-stack" style={{ gap: 12, marginTop: 12 }}>
                    {resolved.visibleOptionalFields.map((field) => (
                      <DynamicFieldInput
                        key={field.id}
                        field={field}
                        value={resolved.values[field.id]}
                        error={validationMap[field.id]}
                        onChange={(v) => handleFieldChange(field.id, v)}
                      />
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 4. İlişkili Kayıtlar & Maskelenmiş Ek Dosyalar */}
          {(resolved.suggestedLinks.length > 0 || screenshotFile) && (
            <div className="qc-card qc-card-pad qc-stack" style={{ gap: 12 }}>
              {resolved.suggestedLinks.map((link) => {
                const linkId = `jira-link-${link.label}`;
                const linkErr = validationMap[`link:${link.label}`];
                return (
                  <div key={link.label}>
                    <label className="qc-label" htmlFor={linkId}>
                      {link.label}
                      {link.required && (
                        <span className="qc-req-mark" aria-hidden="true">
                          {' '}
                          *
                        </span>
                      )}
                    </label>
                    <input
                      id={linkId}
                      type="text"
                      className="qc-input qc-mono"
                      aria-required={link.required}
                      aria-invalid={Boolean(linkErr)}
                      placeholder={link.placeholder ?? 'PAY-1420'}
                      value={linkValues[link.label] ?? ''}
                      onChange={(e) => {
                        setLinkValues((prev) => ({ ...prev, [link.label]: e.target.value }));
                        setValidationMap((prev) => {
                          const next = { ...prev };
                          delete next[`link:${link.label}`];
                          return next;
                        });
                      }}
                    />
                    {linkErr && (
                      <div className="qc-field-error" role="alert">
                        {linkErr}
                      </div>
                    )}
                  </div>
                );
              })}

              {hasPat && (
                <div className="qc-stack" style={{ gap: 8 }}>
                  <h2 className="qc-section-kicker" style={{ margin: 0 }}>
                    Eklenecek Maskelenmiş Dosyalar
                  </h2>
                  {screenshotFile && (
                    <label className="qc-check-chip" htmlFor="chk-att-shot">
                      <input
                        id="chk-att-shot"
                        type="checkbox"
                        className="qc-checkbox"
                        style={{ marginTop: 0 }}
                        checked={attachScreenshot}
                        onChange={(e) => setAttachScreenshot(e.target.checked)}
                      />
                      <span>{screenshotFile.name}</span>
                    </label>
                  )}
                  <label className="qc-check-chip" htmlFor="chk-att-zip">
                    <input
                      id="chk-att-zip"
                      type="checkbox"
                      className="qc-checkbox"
                      style={{ marginTop: 0 }}
                      checked={attachZip}
                      onChange={(e) => setAttachZip(e.target.checked)}
                    />
                    <span>Maskelenmiş kanıt paketi (.zip)</span>
                  </label>
                </div>
              )}
            </div>
          )}

          {/* Opsiyonel Jira Wiki önizlemesi */}
          <div>
            <button
              type="button"
              className="qc-link-btn"
              onClick={() => setShowWikiPreview((v) => !v)}
            >
              {showWikiPreview ? 'Jira biçimi önizlemesini gizle' : 'Jira Wiki / Markdown önizle'}
            </button>
            {showWikiPreview && (
              <pre className="qc-code" tabIndex={0} style={{ marginTop: 10 }}>
                {prefs.jiraTarget === 'cloud'
                  ? formatJiraCloudMarkdown(draft)
                  : formatJiraWikiMarkup(draft)}
              </pre>
            )}
          </div>
        </div>

        {/* Sağ Ön Kontrol Özeti (1280px) */}
        <aside className="qc-aside" aria-label="Jira Ön Kontrol Özeti">
          <div className="qc-card qc-card-pad">
            <h2 className="qc-section-kicker">Aktarım Özeti</h2>
            <div className="qc-kv-row">
              <span style={{ color: 'var(--text-secondary)' }}>Proje</span>
              <span style={{ fontWeight: 600 }}>{selectedProject.projectKey}</span>
            </div>
            <div className="qc-kv-row">
              <span style={{ color: 'var(--text-secondary)' }}>Bulgu türü</span>
              <span style={{ fontWeight: 600 }}>{selectedRule?.label ?? 'Standart'}</span>
            </div>
            <div className="qc-kv-row">
              <span style={{ color: 'var(--text-secondary)' }}>Zorunlu alanlar</span>
              <span className="qc-tabular" style={{ fontWeight: 600 }}>
                {filledRequiredCount}/{resolved.visibleRequiredFields.length}
              </span>
            </div>
            <div className="qc-kv-row">
              <span style={{ color: 'var(--text-secondary)' }}>Bağlantı</span>
              <span style={{ fontWeight: 600, color: hasPat ? 'var(--status-safe)' : 'var(--text-secondary)' }}>
                {hasPat ? 'Oturum PAT hazır' : 'Yalnızca kopyala'}
              </span>
            </div>
          </div>
        </aside>
      </div>

      {/* Yapışkan Alt Çubuk — Tek birincil aksiyon */}
      <div className="qc-footer" role="region" aria-label="Jira aktarım işlemleri">
        <div className="qc-footer-inner">
          <button
            type="button"
            className="qc-btn qc-btn-ghost qc-btn-collapse-sm"
            aria-label="Bulguya Dön"
            onClick={onBack}
          >
            <ArrowLeft size={14} aria-hidden="true" /> <span className="qc-btn-label">Bulguya Dön</span>
          </button>

          <div className="qc-footer-right">
            {hasPat && bridge.jira ? (
              <>
                {(() => {
                  const copyLabel = copiedJira
                    ? 'Kopyalandı'
                    : prefs.jiraTarget === 'cloud'
                      ? 'Markdown Kopyala'
                      : 'Wiki Kopyala';
                  return (
                    <button
                      type="button"
                      className="qc-btn qc-btn-collapse-sm"
                      aria-label={copyLabel}
                      title={copyLabel}
                      onClick={handleCopyJiraMarkup}
                    >
                      {copiedJira ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}{' '}
                      <span className="qc-btn-label">{copyLabel}</span>
                    </button>
                  );
                })()}
                <button
                  type="button"
                  className="qc-btn qc-btn-primary"
                  disabled={submitting}
                  onClick={handleSubmitToJira}
                >
                  <Send size={14} aria-hidden="true" /> {submitting ? 'Gönderiliyor...' : 'Jira Kaydı Oluştur'}
                </button>
              </>
            ) : (
              <>
                {/* "Bağlan" bağlantısı başlık altındaki cümleye taşındı: footer'da yalnızca 1 birincil + 1 ikincil eylem kalır */}
                <button type="button" className="qc-btn qc-btn-primary" onClick={handleCopyJiraMarkup}>
                  {copiedJira ? <Check size={14} /> : <Copy size={14} />}{' '}
                  {copiedJira
                    ? 'Kopyalandı'
                    : prefs.jiraTarget === 'cloud'
                      ? 'Jira Markdown Kopyala'
                      : 'Jira Wiki Kopyala'}
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
