import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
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
  foldProjectSearchText,
  projectMatchesFoldedQuery,
  buildJiraSubmissionPayload,
  createEvidenceZip,
  describeJiraFieldErrors,
  pickDefaultIssueType,
  stripImageMetadataFromDataUrl,
  formatJiraCloudMarkdown,
  formatJiraWikiMarkup,
  resolveJiraFields,
  validateResolvedFields,
  type FindingReport,
  type JiraAttachmentInput,
  type JiraCreateMetaSnapshot,
  type JiraIssueLinkInput,
  type JiraIssueTypeSummary,
  type JiraProjectSummary,
  type JiraSubmissionResult,
} from '@qa-copilot/jira-kit';
import type { HostBridge, UiPreferences } from '../host-bridge.js';
import { DynamicFieldInput } from './DynamicFieldInput.js';
import { StateView } from './StateView.js';
import { FieldMeta } from './FieldMeta.js';

export interface JiraExportViewProps {
  bridge: HostBridge;
  prefs: UiPreferences;
  /** Güvenlik garantisi: Yalnızca maskelenmiş paket props olarak geçilir */
  sanitizedBundle: EvidenceBundle;
  redactionReport: RedactionReport;
  draft: FindingReport;
  /** Ekip yapılandırmasındaki proje profilleri (isteğe bağlı). Proje listesi her zaman Jira'dan gelir. */
  projects?: JiraProjectProfile[] | undefined;
  /** Son seçilen proje ve kayıt tipini hatırlamak için (gizli değildir). */
  onRememberJiraTarget?: (projectKey: string, issueType: string) => void;
  onBack: () => void;
  onOpenSettings: () => void;
  onStartNew: () => void;
  onNotify: (msg: string) => void;
  /**
   * Kayıt başlığı (Jira özeti). Adım 3'teki başlıkla AYNI değerdir: AppShell'in durumu buraya bağlanır.
   * Verilmezse alan gösterilmez (eski çağıranlar için).
   */
  titleInput?: string | undefined;
  titleEdited?: boolean | undefined;
  titleFromAi?: boolean | undefined;
  titleMaskedCount?: number | undefined;
  onTitleChange?: ((value: string) => void) | undefined;
  onTitleReset?: (() => void) | undefined;
}

/** Jira özet (summary) alanının sınırı; uzun başlık gönderimde kısaltılır (`normalizeSummary`). */
const JIRA_SUMMARY_MAX = 255;

function uint8ToBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]!);
  return btoa(bin);
}

const PROJECT_KEY_RE = /^[A-Z][A-Z0-9_]{0,99}$/;

/**
 * Opsiyonel Jira Aktarım Görünümü (Zero-Confusion, 420px & 1280px uyumlu).
 * - Proje ve kayıt tipi kullanıcının Jira'sından gelir; örnek/sabit proje gösterilmez.
 * - Gönderimi yalnızca Jira'nın zorunlu tuttuğu alanlar durdurur; ekip profili alanları yalnızca öne çıkar.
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
  onRememberJiraTarget,
  onBack,
  onOpenSettings,
  onStartNew,
  onNotify,
  titleInput,
  titleEdited = false,
  titleFromAi = false,
  titleMaskedCount = 0,
  onTitleChange,
  onTitleReset,
}: JiraExportViewProps) {
  const teamProfiles = projects ?? [];
  const [projectInput, setProjectInput] = useState<string>(
    () => prefs.jiraProjectKey || teamProfiles[0]?.projectKey || '',
  );
  const [jiraProjects, setJiraProjects] = useState<JiraProjectSummary[] | null>(null);
  const [projectsLoading, setProjectsLoading] = useState(false);
  const [projectsNotice, setProjectsNotice] = useState<string | null>(null);
  const [verifiedProjectKeys, setVerifiedProjectKeys] = useState<Set<string>>(() => new Set());
  const [verifyingKey, setVerifyingKey] = useState(false);
  const [verifyKeyError, setVerifyKeyError] = useState<string | null>(null);
  const preloadedIssueTypesRef = useRef<{ key: string; types: JiraIssueTypeSummary[] } | null>(null);

  const trimmedInput = projectInput.trim();
  const normalizedUpper = trimmedInput.toUpperCase();
  // Türkçe/İngilizce i-varyantları katlanır: "tci" / "inflight" araması "TCI - Inflight" adını bulur
  const normalizedQuery = foldProjectSearchText(trimmedInput);

  // Hem anahtar hem tam ad (ör. "TCI - Inflight Entertainment") eşleşmesi desteklenir
  const exactKeyProject = jiraProjects?.find((p) => p.key.toUpperCase() === normalizedUpper);
  const exactNameMatches =
    !exactKeyProject && normalizedQuery && jiraProjects
      ? jiraProjects.filter((p) => foldProjectSearchText(p.name) === normalizedQuery)
      : [];
  const knownProject = exactKeyProject ?? (exactNameMatches.length === 1 ? exactNameMatches[0] : undefined);
  const matchedByNameOnly = Boolean(!exactKeyProject && knownProject);
  const projectKey = knownProject ? knownProject.key.toUpperCase() : normalizedUpper;
  const projectKeyValid = PROJECT_KEY_RE.test(projectKey);

  const projectSuggestions = useMemo(() => {
    if (!jiraProjects || jiraProjects.length === 0 || knownProject || !normalizedQuery) return [];
    return jiraProjects.filter((p) => projectMatchesFoldedQuery(p, normalizedQuery)).slice(0, 20);
  }, [jiraProjects, knownProject, normalizedQuery]);

  // Erişilebilir öneri kutusu (combobox): ok tuşlarıyla gezilir, Enter seçer, Esc ve odak kaybı kapatır
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [activeSuggestion, setActiveSuggestion] = useState(-1);
  const listboxOpen = suggestionsOpen && projectSuggestions.length > 0;
  const projectInputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    setActiveSuggestion(-1);
  }, [normalizedQuery]);
  function chooseProject(key: string) {
    setProjectInput(key);
    setSuggestionsOpen(false);
    setActiveSuggestion(-1);
    projectInputRef.current?.focus();
  }
  function onProjectKeyDown(e: ReactKeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (projectSuggestions.length === 0) return;
      e.preventDefault();
      setSuggestionsOpen(true);
      const last = projectSuggestions.length - 1;
      setActiveSuggestion((i) =>
        e.key === 'ArrowDown' ? (i >= last ? 0 : i + 1) : i <= 0 ? last : i - 1,
      );
    } else if (e.key === 'Enter' && listboxOpen && activeSuggestion >= 0) {
      const pick = projectSuggestions[activeSuggestion];
      if (pick) {
        e.preventDefault();
        chooseProject(pick.key);
      }
    } else if (e.key === 'Escape' && listboxOpen) {
      e.preventDefault();
      setSuggestionsOpen(false);
    }
  }

  // Ekip profili yalnızca seçilen proje için varsa kullanılır (yoksa yalnızca Jira'nın şeması)
  const teamProfile = useMemo(
    () => teamProfiles.find((p) => p.projectKey.toUpperCase() === projectKey),
    [teamProfiles, projectKey],
  );
  const rules = teamProfile?.findingTypeRules ?? [];

  const [selectedRuleId, setSelectedRuleId] = useState<string>('');
  useEffect(() => {
    const match = rules.find((r) => r.findingCategory === draft.findingCategory);
    setSelectedRuleId(match?.id ?? teamProfile?.defaultFindingRuleId ?? rules[0]?.id ?? '');
    setFieldValues({});
    setTouchedFields(new Set());
    setValidationMap({});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [teamProfile, draft.findingCategory]);

  const selectedRule = useMemo(() => rules.find((r) => r.id === selectedRuleId), [rules, selectedRuleId]);

  const [issueTypes, setIssueTypes] = useState<JiraIssueTypeSummary[] | null>(null);
  const [issueTypeName, setIssueTypeName] = useState<string>(prefs.jiraIssueType);
  const [issueTypesNotice, setIssueTypesNotice] = useState<string | null>(null);

  // Liste yüklendiyse listedeki ya da kullanıcı tarafından Jira'da doğrulanan anahtar hazırdır
  const projectReady =
    projectKeyValid &&
    (jiraProjects === null ||
      jiraProjects.length === 0 ||
      Boolean(knownProject) ||
      verifiedProjectKeys.has(projectKey));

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

  // 1) Bağlıysa projeleri Jira'dan bir kez yükle
  useEffect(() => {
    if (!hasPat || !conn.baseUrl || !bridge.jira?.listProjects || missingCloudEmail) return;
    let alive = true;
    setProjectsNotice(null);
    setProjectsLoading(true);
    bridge.jira
      .listProjects(conn)
      .then((list) => {
        if (!alive) return;
        setJiraProjects(list);
        if (list.length === 0) setProjectsNotice('Bu hesabın erişebildiği proje bulunamadı; proje anahtarını elle yazabilirsin.');
      })
      .catch((err: unknown) => {
        if (!alive) return;
        setJiraProjects(null);
        setProjectsNotice(
          `Proje listesi alınamadı (${err instanceof Error ? err.message : 'bilinmeyen hata'}); proje anahtarını elle yazabilirsin.`,
        );
      })
      .finally(() => {
        if (alive) setProjectsLoading(false);
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasPat, conn, missingCloudEmail]);

  useEffect(() => {
    setVerifyKeyError(null);
  }, [projectKey, conn]);

  const projectKeyRef = useRef(projectKey);
  projectKeyRef.current = projectKey;

  async function handleVerifyProjectKey() {
    if (!bridge.jira?.listIssueTypes || !projectKeyValid || verifyingKey) return;
    const key = projectKey;
    setVerifyingKey(true);
    setVerifyKeyError(null);
    try {
      const types = await bridge.jira.listIssueTypes(conn, key);
      preloadedIssueTypesRef.current = { key, types };
      setVerifiedProjectKeys((prev) => {
        const next = new Set(prev);
        next.add(key);
        return next;
      });
    } catch (err: unknown) {
      // Kullanıcı bu arada başka anahtar yazdıysa eski anahtarın hatası yeni girdinin altında görünmez
      if (projectKeyRef.current !== key) return;
      setVerifyKeyError(err instanceof Error ? err.message : `"${key}" projesi doğrulanamadı.`);
    } finally {
      setVerifyingKey(false);
    }
  }

  // 2) Proje seçilince kayıt tiplerini yükle ve varsayılanı seç (kural > son kullanılan > Bug/Hata)
  useEffect(() => {
    setIssueTypes(null);
    setIssueTypesNotice(null);
    setCreateMeta(undefined);
    if (!hasPat || !projectReady || !bridge.jira?.listIssueTypes || missingCloudEmail) return;
    const preloaded = preloadedIssueTypesRef.current;
    if (preloaded && preloaded.key === projectKey) {
      preloadedIssueTypesRef.current = null;
      setIssueTypes(preloaded.types);
      const pick = pickDefaultIssueType(
        preloaded.types,
        selectedRule?.issueTypeOverride ?? (issueTypeName || teamProfile?.defaultIssueType),
      );
      if (pick) setIssueTypeName(pick.name);
      else setIssueTypesNotice('Bu projede oluşturulabilecek kayıt tipi yok.');
      return;
    }
    let alive = true;
    bridge.jira
      .listIssueTypes(conn, projectKey)
      .then((types) => {
        if (!alive) return;
        setIssueTypes(types);
        const pick = pickDefaultIssueType(types, selectedRule?.issueTypeOverride ?? (issueTypeName || teamProfile?.defaultIssueType));
        if (pick) setIssueTypeName(pick.name);
        else setIssueTypesNotice('Bu projede oluşturulabilecek kayıt tipi yok.');
      })
      .catch((err: unknown) => {
        if (alive) setIssueTypesNotice(err instanceof Error ? err.message : 'Kayıt tipleri alınamadı.');
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasPat, projectReady, projectKey, conn, missingCloudEmail]);

  // Kural kendi kayıt tipini istiyorsa ve projede varsa ona geç
  useEffect(() => {
    const wanted = selectedRule?.issueTypeOverride;
    if (!wanted || !issueTypes) return;
    const hit = pickDefaultIssueType(issueTypes, wanted);
    if (hit && hit.name.toLowerCase() === wanted.toLowerCase()) setIssueTypeName(hit.name);
  }, [selectedRule?.issueTypeOverride, issueTypes]);

  const effectiveIssueType =
    issueTypeName.trim() || selectedRule?.issueTypeOverride || teamProfile?.defaultIssueType || 'Bug';

  async function refreshCreateMeta() {
    if (!bridge.jira || !hasPat || !conn.baseUrl || !projectReady) return;
    if (missingCloudEmail) {
      setMetaNotice('Jira Cloud bağlantısı için Ayarlar bölümünden e-posta adresini gir.');
      return;
    }
    setLoadingMeta(true);
    setMetaNotice(null);
    try {
      const snap = await bridge.jira.fetchCreateMeta(conn, projectKey, effectiveIssueType);
      setCreateMeta(snap);
    } catch (err) {
      setCreateMeta(undefined);
      // Jira'nın gerçek nedenini göster (genel "alınamadı" yerine)
      setMetaNotice(
        `Jira alan listesi alınamadı: ${err instanceof Error ? err.message : 'bilinmeyen hata'}. Yalnızca başlık ve açıklama gönderilir.`,
      );
    } finally {
      setLoadingMeta(false);
    }
  }

  // 3) Proje + kayıt tipi belli olunca Jira'nın alan şemasını oku
  useEffect(() => {
    if (hasPat && conn.baseUrl && bridge.jira && projectReady && (issueTypes !== null || !bridge.jira.listIssueTypes)) {
      void refreshCreateMeta();
    } else {
      setCreateMeta(undefined);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasPat, projectReady, projectKey, effectiveIssueType, issueTypes]);

  const resolved = useMemo(
    () =>
      resolveJiraFields({
        draft,
        bundle: sanitizedBundle,
        projectProfile: teamProfile,
        findingRule: selectedRule,
        createMeta,
        currentValues: fieldValues,
        touchedFieldIds: touchedFields,
      }),
    [draft, sanitizedBundle, teamProfile, selectedRule, createMeta, fieldValues, touchedFields],
  );

  const screenshotFiles = useMemo(
    () => sanitizedBundle.files.filter((f) => f.kind === 'screenshot' && Boolean(f.dataUrl)),
    [sanitizedBundle.files],
  );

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
    if (!projectReady) {
      const msg = 'Önce kaydın açılacağı Jira projesini seç.';
      setSubmitError(msg);
      onNotify(msg);
      document.getElementById('jira-project-input')?.focus();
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
      onNotify(`Jira ${errors.length} alanın doldurulmasını istiyor`);
      return;
    }

    const attachments: JiraAttachmentInput[] = [];
    if (attachScreenshot && screenshotFiles.length > 0) {
      const usedNames = new Set<string>();
      for (const shot of screenshotFiles) {
        if (!shot.dataUrl) continue;
        // Son kapı: Jira'ya giden her görselde metadata (EXIF/GPS) kalmaz
        const cleanDataUrl = stripImageMetadataFromDataUrl(shot.dataUrl);
        const comma = cleanDataUrl.indexOf(',');
        const base64Content = comma >= 0 ? cleanDataUrl.slice(comma + 1) : cleanDataUrl;
        let filename = shot.name;
        if (usedNames.has(filename)) {
          const dot = filename.lastIndexOf('.');
          const stem = dot > 0 ? filename.slice(0, dot) : filename;
          const ext = dot > 0 ? filename.slice(dot) : '';
          let n = 2;
          while (usedNames.has(`${stem}-${n}${ext}`)) n++;
          filename = `${stem}-${n}${ext}`;
        }
        usedNames.add(filename);
        attachments.push({
          id: shot.id,
          filename,
          mimeType: shot.mimeType,
          base64Content,
          sizeBytes: shot.sizeBytes,
        });
      }
    }
    if (attachZip) {
      const zipBytes = createEvidenceZip(sanitizedBundle, draft, redactionReport, {
        includeJiraArtifacts: true,
      });
      attachments.push({
        id: 'evidence-zip',
        filename: `qa-evidence-${projectKey.toLowerCase()}.zip`,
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
      projectKey,
      draft,
      resolved: { ...resolved, issueTypeName: effectiveIssueType },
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
      if (res.status !== 'failed') onRememberJiraTarget?.(projectKey, effectiveIssueType);
      if (res.status === 'failed' && res.fieldErrors) {
        setValidationMap(res.fieldErrors);
        // Hatalı alan "Diğer alanlar" içindeyse görünür olsun
        if (resolved.visibleOptionalFields.some((f) => res.fieldErrors?.[f.id])) setShowOptional(true);
      }
      if (res.status === 'created') {
        onNotify(`${res.issueKey} oluşturuldu`);
      } else if (res.status === 'partial') {
        onNotify(`${res.issueKey} oluşturuldu; bazı ekler yüklenemedi`);
      } else if (res.status === 'unknown') {
        onNotify('Jira yanıtı belirsiz — mükerrer kayıt açmamak için önce Jira’yı kontrol et');
      } else {
        // Alan hatalarını formdaki adlarıyla yaz (customfield_10301 -> "Test Ortamı (customfield_10301)")
        const labels = Object.fromEntries(resolved.allFields.map((f) => [f.id, f.label]));
        const msg =
          res.fieldErrors && Object.keys(res.fieldErrors).length > 0
            ? describeJiraFieldErrors(res.fieldErrors, labels)
            : (res.errorMessage ?? 'Jira aktarımı başarısız oldu.');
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
        <div className="qc-card qc-card-pad qc-stack qc-gap-14" role="alert">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--status-warn)', fontWeight: 600 }}>
            <AlertTriangle size={18} aria-hidden="true" />
            <span>Jira yanıtı alınamadı — kayıt oluşmuş olabilir.</span>
          </div>
          <p className="qc-row-meta" style={{ margin: 0, fontSize: 'var(--fs-sm)' }}>
            {result.errorMessage ??
              'Bağlantı koptu veya zaman aşımına uğradı. Mükerrer kayıt açmamak için önce Jira projesini kontrol et.'}
          </p>
          <div className="qc-wrap-row">
            <button
              type="button"
              className="qc-btn qc-btn-primary"
              onClick={() => setResult(null)}
            >
              Kontrol ettim, forma dön
            </button>
            <button type="button" className="qc-btn" onClick={onBack}>
              <ArrowLeft size={14} /> Bulguya dön
            </button>
            <button type="button" className="qc-btn qc-btn-ghost" onClick={onStartNew}>
              Yeni kayıt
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
        <div className="qc-card qc-card-pad qc-stack qc-gap-14">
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
            <div className="qc-detail-panel qc-mt-0" role="status">
              {result.warnings.map((w, idx) => (
                <div className="qc-row-meta" key={idx}>
                  {w}
                </div>
              ))}
            </div>
          )}

          {result.attachmentResults.length > 0 && (
            <div className="qc-detail-panel qc-mt-0">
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
            <div className="qc-detail-panel qc-mt-0">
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

          <div className="qc-wrap-row">
            {safeIssueUrl && (
              <a
                href={safeIssueUrl}
                target="_blank"
                rel="noreferrer"
                className="qc-btn qc-btn-primary"
                style={{ textDecoration: 'none' }}
              >
                Jira&apos;da aç <ExternalLink size={14} />
              </a>
            )}
            {result.status === 'partial' && (
              <button
                type="button"
                className="qc-btn"
                disabled={submitting}
                onClick={handleRetryFailedArtifacts}
              >
                Eksik ekleri tekrar dene
              </button>
            )}
            <button type="button" className="qc-btn qc-btn-ghost" onClick={onStartNew}>
              Yeni kayıt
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
                'Projeyi seç; Jira bir alan isterse doldur ve kaydı oluştur.'
              ) : (
                <>
                  Bulguyu Jira biçiminde kopyala veya kayıt açmak için{' '}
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

          {/* Kayıt başlığı: Jira'da ilk okunan şey; Adım 3'e dönmeden düzenlenir (manuel test bulgusu) */}
          {titleInput !== undefined && onTitleChange && (
            <div className="qc-card qc-card-pad">
              <div className="qc-field-head">
                <label className="qc-label" htmlFor="jira-title">
                  Kayıt başlığı
                </label>
                <FieldMeta
                  id="jira-title-meta"
                  label="Kayıt başlığı"
                  source={titleEdited ? 'edited' : titleFromAi ? 'ai' : 'auto'}
                  baselineIsAi={titleFromAi}
                  maskedCount={titleEdited ? titleMaskedCount : 0}
                  length={titleInput.length}
                  max={JIRA_SUMMARY_MAX}
                  onReset={() => onTitleReset?.()}
                />
              </div>
              <input
                id="jira-title"
                className="qc-input"
                value={titleInput}
                aria-describedby="jira-title-meta"
                onChange={(e) => onTitleChange(e.target.value)}
              />
            </div>
          )}

          {/* 1. Hedef: proje ve kayıt tipi kullanıcının Jira'sından gelir */}
          {hasPat && (
            <div className="qc-card qc-card-pad qc-stack qc-gap-3">
              <div className="qc-two-col">
                <div>
                  <label className="qc-label" htmlFor="jira-project-input">
                    Jira projesi
                  </label>
                  <input
                    id="jira-project-input"
                    className="qc-input qc-mono"
                    autoComplete="off"
                    spellCheck={false}
                    placeholder={jiraProjects && jiraProjects.length > 0 ? 'Proje adı veya anahtar yaz' : 'Proje anahtarı, ör. QA'}
                    aria-describedby="jira-project-hint"
                    aria-invalid={Boolean(trimmedInput) && !projectReady}
                    role="combobox"
                    aria-autocomplete="list"
                    aria-expanded={listboxOpen}
                    aria-controls="jira-project-listbox"
                    {...(listboxOpen && activeSuggestion >= 0
                      ? { 'aria-activedescendant': `jira-project-option-${activeSuggestion}` }
                      : {})}
                    ref={projectInputRef}
                    value={projectInput}
                    onChange={(e) => {
                      setProjectInput(e.target.value);
                      setSuggestionsOpen(true);
                    }}
                    onFocus={() => setSuggestionsOpen(true)}
                    onBlur={() => setSuggestionsOpen(false)}
                    onKeyDown={onProjectKeyDown}
                  />
                  {listboxOpen && (
                    <ul id="jira-project-listbox" className="qc-project-list" role="listbox" aria-label="Eşleşen Jira projeleri">
                      {projectSuggestions.map((p, idx) => (
                        <li
                          key={p.key}
                          id={`jira-project-option-${idx}`}
                          role="option"
                          aria-selected={idx === activeSuggestion}
                          className="qc-project-option"
                          // mousedown'da seçilir ve varsayılan engellenir: kutu odağı kaybetmez (blur listeyi kapatmadan önce)
                          onMouseDown={(e) => {
                            e.preventDefault();
                            chooseProject(p.key);
                          }}
                        >
                          <span className="qc-mono qc-fw-600">{p.key}</span>
                          <span className="qc-text-2">{p.name}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                  <p id="jira-project-hint" className="qc-row-meta">
                    {projectsLoading
                      ? 'Projeler Jira’dan okunuyor…'
                      : knownProject
                        ? matchedByNameOnly
                          ? `${knownProject.key} · ${knownProject.name}`
                          : knownProject.name
                        : verifyKeyError
                          ? verifyKeyError
                          : projectsNotice
                            ? projectsNotice
                            : projectSuggestions.length > 0
                              ? `${projectSuggestions.length === 20 ? 'İlk 20' : projectSuggestions.length} eşleşen proje; listeden seç.`
                              : trimmedInput && jiraProjects && jiraProjects.length > 0
                              ? `"${projectKey}" bu hesabın projeleri arasında yok.`
                              : jiraProjects && jiraProjects.length > 0
                                ? `Erişebildiğin ${jiraProjects.length} projeden birini seç.`
                                : 'Kaydın açılacağı projenin anahtarını yaz.'}
                  </p>
                  {projectKeyValid &&
                    jiraProjects &&
                    jiraProjects.length > 0 &&
                    !knownProject &&
                    projectSuggestions.length === 0 &&
                    !verifiedProjectKeys.has(projectKey) &&
                    bridge.jira?.listIssueTypes && (
                      <button
                        type="button"
                        className="qc-text-link qc-row-meta"
                        disabled={verifyingKey}
                        onClick={() => void handleVerifyProjectKey()}
                      >
                        {verifyingKey ? 'Anahtar doğrulanıyor…' : 'Jira’da anahtarı kontrol et'}
                      </button>
                    )}
                </div>

                <div>
                  <label className="qc-label" htmlFor="jira-issuetype">
                    Kayıt tipi
                  </label>
                  {issueTypes && issueTypes.some((t) => !t.subtask) ? (
                    <select
                      id="jira-issuetype"
                      className="qc-select"
                      value={effectiveIssueType}
                      onChange={(e) => setIssueTypeName(e.target.value)}
                    >
                      {issueTypes
                        .filter((t) => !t.subtask)
                        .map((t) => (
                          <option key={t.id} value={t.name}>
                            {t.name}
                          </option>
                        ))}
                    </select>
                  ) : (
                    <input
                      id="jira-issuetype"
                      className="qc-input"
                      disabled={!projectReady}
                      placeholder="Bug"
                      value={issueTypeName}
                      onChange={(e) => setIssueTypeName(e.target.value)}
                    />
                  )}
                  {issueTypesNotice && <p className="qc-row-meta">{issueTypesNotice}</p>}
                </div>
              </div>

              {rules.length > 1 && (
                <div>
                  <label className="qc-label" htmlFor="jira-rule-select">
                    Ekip kuralı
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
                    {rules.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {projectReady && (
                <div className="qc-report-tools">
                  <span className="qc-row-meta" role="status">
                    {loadingMeta
                      ? 'Jira alanları okunuyor…'
                      : (metaNotice ??
                        (createMeta
                          ? resolved.visibleRequiredFields.length > 0
                            ? `Jira ${resolved.visibleRequiredFields.length} alanın doldurulmasını istiyor.`
                            : 'Jira ek alan istemiyor; başlık ve açıklama hazır.'
                          : ''))}
                  </span>
                  <button type="button" className="qc-link-btn" disabled={loadingMeta} onClick={refreshCreateMeta}>
                    <RefreshCw size={12} aria-hidden="true" /> Alanları yenile
                  </button>
                </div>
              )}
            </div>
          )}

          {/* 2. Jira'nın istediği alanlar + isteğe bağlı diğer alanlar */}
          {hasPat && projectReady && (loadingMeta || resolved.visibleRequiredFields.length > 0 || resolved.visibleOptionalFields.length > 0) && (
            <div className="qc-card qc-card-pad qc-stack qc-gap-3">
              {loadingMeta && !createMeta ? (
                <StateView variant="loading" title="Jira alanları okunuyor" description="Proje şeması okunuyor…" lines={3} />
              ) : (
                resolved.visibleRequiredFields.length > 0 && (
                  <>
                    <div className="qc-report-tools">
                      <h2 className="qc-section-kicker">Jira’nın istediği alanlar</h2>
                      <span className="qc-pill qc-tabular">
                        {filledRequiredCount}/{resolved.visibleRequiredFields.length} hazır
                      </span>
                    </div>
                    {resolved.visibleRequiredFields.map((field) => (
                      <DynamicFieldInput
                        key={field.id}
                        field={field}
                        value={resolved.values[field.id]}
                        error={validationMap[field.id]}
                        onChange={(v) => handleFieldChange(field.id, v)}
                      />
                    ))}
                  </>
                )
              )}

              {resolved.visibleOptionalFields.length > 0 && (
                <div>
                  <button type="button" className="qc-link-btn" aria-expanded={showOptional} onClick={() => setShowOptional((v) => !v)}>
                    {showOptional
                      ? 'İsteğe bağlı alanları gizle'
                      : `İsteğe bağlı alanlar (${resolved.visibleOptionalFields.length})`}
                  </button>
                  {showOptional && (
                    <div className="qc-stack qc-gap-3 qc-mt-3">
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
          )}

          {/* 4. İlişkili Kayıtlar & Maskelenmiş Ek Dosyalar */}
          {(resolved.suggestedLinks.length > 0 || screenshotFiles.length > 0 || hasPat) && (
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
                  <h2 className="qc-section-kicker qc-m-0">
                    Eklenecek maskelenmiş dosyalar
                  </h2>
                  {screenshotFiles.length > 0 && (
                    <label className="qc-check-chip" htmlFor="chk-att-shot">
                      <input
                        id="chk-att-shot"
                        type="checkbox"
                        className="qc-checkbox qc-mt-0"
                        checked={attachScreenshot}
                        onChange={(e) => setAttachScreenshot(e.target.checked)}
                      />
                      <span>
                        {screenshotFiles.length === 1
                          ? screenshotFiles[0]!.name
                          : `Tüm ekran görüntüleri (${screenshotFiles.length} adet)`}
                      </span>
                    </label>
                  )}
                  <label className="qc-check-chip" htmlFor="chk-att-zip">
                    <input
                      id="chk-att-zip"
                      type="checkbox"
                      className="qc-checkbox qc-mt-0"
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
        <aside className="qc-aside" aria-label="Jira ön kontrol özeti">
          <div className="qc-card qc-card-pad">
            <h2 className="qc-section-kicker">Aktarım özeti</h2>
            <div className="qc-kv-row">
              <span className="qc-text-2">Proje</span>
              <span className="qc-fw-600">{projectReady ? projectKey : 'Seçilmedi'}</span>
            </div>
            <div className="qc-kv-row">
              <span className="qc-text-2">Kayıt tipi</span>
              <span className="qc-fw-600">{projectReady ? effectiveIssueType : 'Seçilmedi'}</span>
            </div>
            {selectedRule && (
              <div className="qc-kv-row">
                <span className="qc-text-2">Ekip kuralı</span>
                <span className="qc-fw-600">{selectedRule.label}</span>
              </div>
            )}
            {resolved.visibleRequiredFields.length > 0 && (
              <div className="qc-kv-row">
                <span className="qc-text-2">Jira’nın istediği alanlar</span>
                <span className="qc-tabular qc-fw-600">
                  {filledRequiredCount}/{resolved.visibleRequiredFields.length}
                </span>
              </div>
            )}
            <div className="qc-kv-row">
              <span className="qc-text-2">Bağlantı</span>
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
            aria-label="Bulguya dön"
            onClick={onBack}
          >
            <ArrowLeft size={14} aria-hidden="true" /> <span className="qc-btn-label">Bulguya dön</span>
          </button>

          <div className="qc-footer-right">
            {hasPat && bridge.jira ? (
              <>
                {(() => {
                  const copyLabel = copiedJira
                    ? 'Kopyalandı'
                    : prefs.jiraTarget === 'cloud'
                      ? 'Markdown kopyala'
                      : 'Wiki kopyala';
                  return (
                    <button
                      type="button"
                      className="qc-btn qc-btn-collapse"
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
                  <Send size={14} aria-hidden="true" /> {submitting ? 'Gönderiliyor…' : 'Jira kaydı oluştur'}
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
                      ? 'Jira Markdown kopyala'
                      : 'Jira Wiki kopyala'}
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
