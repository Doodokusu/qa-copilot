import { useEffect, useMemo, useRef, useState, type SetStateAction } from 'react';
import { ArrowRight } from 'lucide-react';
import {
  DEFAULT_CAPTURE_SETTINGS,
  EvidenceBundleSchema,
  FINDING_CATEGORY_LABELS,
  MAX_BUNDLE_SCREENSHOTS,
  resolveCaptureSettings,
  type EvidenceBundle,
  type EvidenceFile,
  type FindingCategory,
  type TeamConfig,
} from '@qa-copilot/core';
import { redactEvidenceBundle, type RedactionOptions } from '@qa-copilot/redaction';
import {
  buildDraftFromBundle,
  createEvidenceZip,
  stripImageMetadataFromDataUrl,
  formatFindingJson,
  formatPlainText,
  formatStandardMarkdown,
  type BugDraft,
  type DraftTone,
} from '@qa-copilot/jira-kit';
import {
  MockLlmProvider,
  PROVIDER_PRESETS,
  ResilientLlmClient,
  buildCopyableByoChatPrompt,
  parseByoChatResponse,
} from '@qa-copilot/llm-adapters';
import type { HostBridge, LiveSessionSnapshot, UiPreferences } from './host-bridge.js';
import { screenshotIssueMessage } from './capture-hints.js';
import { isMacPlatform } from './platform.js';
import { ingestEvidenceText, newEvidenceId } from './ingest.js';
import { createSampleEvidenceBundle, generateSampleScreenshotDataUrl } from './sample-data.js';
import { BlurTargetModal } from './components/BlurTargetModal.js';
import { BundleSummaryAside } from './components/BundleSummaryAside.js';
import { AiAssistPanel } from './components/AiAssistPanel.js';
import { ByoChatPanel } from './components/ByoChatPanel.js';
import { DraftReportBody } from './components/DraftReportBody.js';
import { CaptureStep } from './components/CaptureStep.js';
import { OnboardingView } from './components/OnboardingView.js';
import { PrivacyReviewStep } from './components/PrivacyReviewStep.js';
import { AppHeader } from './components/AppHeader.js';
import { FlowFooter } from './components/FlowFooter.js';
import { FlowStepper } from './components/FlowStepper.js';
import { type DraftViewMode, type EvidenceSelection, type FlowStep } from './flow-types.js';
import { GuideModal } from './components/GuideModal.js';
import { EvidenceCard } from './components/EvidenceCard.js';

import { JiraExportView } from './components/JiraExportView.js';
import { SessionSummaryCard } from './components/SessionSummaryCard.js';
import { SettingsView } from './components/SettingsView.js';

import { TimelineView } from './components/TimelineView.js';
import { ViewTabs, tabPanelProps } from './components/ViewTabs.js';
import { buildTimeline } from './timeline.js';

export interface AppShellProps {
  bridge: HostBridge;
  initialBundle?: EvidenceBundle | null;
}

const REPORT_VIEWS = [
  ['preview', 'Önizleme'],
  ['markdown', 'Markdown'],
  ['plain', 'Düz Metin'],
  ['json', 'JSON'],
] as const;

function createEmptyBundle(channel: 'web' | 'mobile' | 'api' = 'api'): EvidenceBundle {
  return {
    id: newEvidenceId('bundle'),
    createdAt: new Date().toISOString(),
    channel,
    environment: {
      platform: channel,
      browser: typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 48) : 'Tarayıcı',
    },
    steps: [],
    networkErrors: [],
    consoleErrors: [],
    files: [],
    noiseFilteredCount: 0,
  };
}

export function AppShell({ bridge, initialBundle = null }: AppShellProps) {
  const [prefs, setPrefs] = useState<UiPreferences>(() => {
    const initial = bridge.loadPreferences();
    if (typeof document !== 'undefined') {
      document.documentElement.setAttribute('data-theme', initial.theme);
    }
    return initial;
  });
  const [teamConfig, setTeamConfig] = useState<TeamConfig | null>(() => bridge.loadTeamConfig?.() ?? null);
  const [showSettings, setShowSettings] = useState(false);
  const [showJiraExportView, setShowJiraExportView] = useState(false);
  const [bundle, setBundleUnchecked] = useState<EvidenceBundle | null>(initialBundle);
  const [inlineAlert, setInlineAlert] = useState<{ text: string; tone: 'warn' | 'danger' } | null>(null);
  const [copiedDraft, setCopiedDraft] = useState(false);
  const [copiedByo, setCopiedByo] = useState(false);
  /**
   * AGENTS.md §2: kanıt paketi şemadan geçmeden state'e girmez (yakalama, dosya/pano ayrıştırma, eklenti olayı).
   * Geçersiz sonuç reddedilir, önceki paket korunur.
   */
  const setBundle = (update: SetStateAction<EvidenceBundle | null>) => {
    setBundleUnchecked((prev) => {
      const next = typeof update === 'function' ? update(prev) : update;
      if (next === null || EvidenceBundleSchema.safeParse(next).success) return next;
      window.setTimeout(() => {
        setInlineAlert({ text: 'Kanıt biçimi doğrulanamadı; pakete eklenmedi.', tone: 'danger' });
      }, 0);
      return prev;
    });
  };
  const [step, setStep] = useState<FlowStep>(1);

  // Adım 1 seçim durumu (Checkbox ile)
  const [selected, setSelected] = useState<EvidenceSelection>({
    screenshot: true,
    errors: true,
    steps: true,
    files: true,
  });
  const [expanded, setExpanded] = useState<string | null>(null);
  const [showPasteBox, setShowPasteBox] = useState(false);
  const [pasteInput, setPasteInput] = useState('');
  const [isDragOver, setIsDragOver] = useState(false);

  // Görsel blur ve kullanım kılavuzu modalları
  const [blurTargetId, setBlurTargetId] = useState<string | null>(null);
  const [showGuide, setShowGuide] = useState(false);

  // Adım 3 düzenleme (araç-agnostik Bulgu Kaydı)
  const [tone, setTone] = useState<DraftTone>('standard');
  const [draftView, setDraftView] = useState<DraftViewMode>('preview');
  const [customTitle, setCustomTitle] = useState<string | null>(null);
  const [customCategory, setCustomCategory] = useState<FindingCategory | null>(null);
  const [externalDraft, setExternalDraft] = useState<BugDraft | null>(null);
  const [showByoImport, setShowByoImport] = useState(false);
  const [byoJsonInput, setByoJsonInput] = useState('');
  const [redactionCategoryFilter, setRedactionCategoryFilter] = useState<string | null>(null);
  const [showAllTimeline, setShowAllTimeline] = useState(false);
  const [showTechJson, setShowTechJson] = useState(false);
  const [hasLlmKey, setHasLlmKey] = useState(false);
  const [generatingAi, setGeneratingAi] = useState(false);
  // Ekran görüntüsü AI'ya YALNIZCA kullanıcı işaretlerse gider (görseldeki yazı metin maskelemesinden geçmez)
  const [sendScreenshotToAi, setSendScreenshotToAi] = useState(false);
  const [aiNotice, setAiNotice] = useState<string | null>(null);
  const aiAbortRef = useRef<AbortController | null>(null);

  // Canlı eklenti kayıt oturumu (yalnızca extension modunda aktiftir)
  const [liveSession, setLiveSession] = useState<LiveSessionSnapshot>({
    recording: false,
    stepsCount: 0,
    errorsCount: 0,
    noiseFilteredCount: 0,
    screenshotsCount: 0,
  });
  const [liveScreenshots, setLiveScreenshots] = useState<EvidenceFile[]>([]);
  const [capturingLive, setCapturingLive] = useState(false);

  // Toast bildirimi
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const bundleRef = useRef<EvidenceBundle | null>(bundle);
  bundleRef.current = bundle;
  const skipNextPersistRef = useRef(false);
  // Aynı yakalama paketinin hem RPC yanıtı hem BUG_CAPTURED yayınıyla çift işlenip uyarıyı silmesini önler
  const lastAppliedCaptureIdRef = useRef<string | null>(null);
  const lastAppliedShotIdRef = useRef<string | null>(null);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', prefs.theme);
    bridge.savePreferences(prefs);
  }, [prefs, bridge]);

  useEffect(() => {
    if (!bridge.llm) {
      setHasLlmKey(false);
      return;
    }
    bridge.llm.hasSessionApiKey().then(setHasLlmKey).catch(() => setHasLlmKey(false));
  }, [bridge, showSettings, prefs.llmProvider]);

  useEffect(() => {
    return () => {
      aiAbortRef.current?.abort();
    };
  }, []);

  function resetDraftOverrides() {
    aiAbortRef.current?.abort();
    aiAbortRef.current = null;
    setGeneratingAi(false);
    setSendScreenshotToAi(false);
    setAiNotice(null);
    setCustomTitle(null);
    setCustomCategory(null);
    setExternalDraft(null);
    setShowJiraExportView(false);
    setInlineAlert(null);
    setExpanded(null);
    setRedactionCategoryFilter(null);
    setShowAllTimeline(false);
    setShowTechJson(false);
  }

  // Panel kapalıyken (kısayol) veya önceki oturumda yakalanan son bulgu geri yüklenir; canlı bulgu varsa ezilmez
  useEffect(() => {
    if (!bridge.loadPendingBundle) return;
    let cancelled = false;
    bridge
      .loadPendingBundle()
      .then((restored) => {
        if (cancelled || !restored) return;
        skipNextPersistRef.current = true;
        setBundle((prev) => prev ?? restored);
        notify('Son yakalanan bulgu geri yüklendi');
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bridge]);

  // Açık paketteki yerel düzenlemeler (yeni görsel, çıkarma, alan gizleme) yenilemede kaybolmasın
  useEffect(() => {
    if (!bundle || !bridge.savePendingBundle) return;
    if (skipNextPersistRef.current) {
      skipNextPersistRef.current = false;
      return;
    }
    void bridge.savePendingBundle(bundle);
  }, [bundle, bridge]);

  async function applyCapturedLiveBundle(captured: EvidenceBundle) {
    if (lastAppliedCaptureIdRef.current === captured.id) return;
    lastAppliedCaptureIdRef.current = captured.id;
    skipNextPersistRef.current = true;
    setBundle(captured);
    setLiveScreenshots([]);
    resetDraftOverrides();
    setStep(1);
    setShowSettings(false);
    const shotCount = captured.files.filter((f) => f.kind === 'screenshot').length;
    // Ekran görüntüsü alınamadıysa neden kaybolmasın: hem düğme hem kısayol (BUG_CAPTURED) yolunda Adım 1'de kalır
    const after = await bridge.getSessionState?.().catch(() => undefined);
    if (after) setLiveSession(after);
    const issueText = shotCount === 0 ? screenshotIssueMessage(after?.screenshotIssue) : '';
    if (issueText) {
      setInlineAlert({ text: issueText, tone: 'warn' });
      notify('Adımlar ve hatalar yakalandı (ekran görüntüsü yok)');
    } else if (shotCount > 1) {
      notify(`${shotCount} ekran görüntüsü, adımlar ve hatalar hazır`);
    } else {
      notify(shotCount === 1 ? 'Ekran görüntüsü, adımlar ve hatalar yakalandı' : 'Adımlar ve hatalar yakalandı');
    }
  }

  useEffect(() => {
    if (bridge.mode !== 'extension') return;
    bridge.getSessionState?.().then((snap) => setLiveSession(snap)).catch(() => {});
    bridge.loadSessionScreenshots?.().then((shots) => setLiveScreenshots(shots)).catch(() => {});
    const unsubSession = bridge.subscribeSessionUpdates?.((snap) => {
      setLiveSession(snap);
      if (snap.screenshotsCount === 0) setLiveScreenshots([]);
    });
    const unsubBug = bridge.subscribeBugCaptured?.((captured) => {
      void applyCapturedLiveBundle(captured);
    });
    const unsubShot = bridge.subscribeScreenshotCaptured?.(({ file, target }) => {
      if (lastAppliedShotIdRef.current === file.id) return;
      lastAppliedShotIdRef.current = file.id;
      if (target === 'bundle' || bundleRef.current !== null) {
        let addedCount = 0;
        let wasDuplicate = false;
        skipNextPersistRef.current = target === 'bundle';
        setBundle((prev) => {
          if (!prev) return prev;
          const existing = prev.files.filter((f) => f.kind === 'screenshot');
          if (existing.some((f) => f.id === file.id)) {
            wasDuplicate = true;
            return prev;
          }
          if (existing.length >= MAX_BUNDLE_SCREENSHOTS) return prev;
          addedCount = existing.length + 1;
          return { ...prev, files: [...prev.files, file] };
        });
        if (!wasDuplicate && addedCount > 0) {
          setSelected((s) => (s.screenshot ? s : { ...s, screenshot: true }));
          notify(`Ekran görüntüsü eklendi (${addedCount}/${MAX_BUNDLE_SCREENSHOTS})`);
        }
        return;
      }
      setLiveScreenshots((prev) => {
        if (prev.some((f) => f.id === file.id) || prev.length >= MAX_BUNDLE_SCREENSHOTS) return prev;
        const next = [...prev, file];
        notify(`Ekran görüntüsü eklendi (${next.length}/${MAX_BUNDLE_SCREENSHOTS})`);
        return next;
      });
    });
    return () => {
      unsubSession?.();
      unsubBug?.();
      unsubShot?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bridge]);

  async function handleStartLiveSession() {
    if (!bridge.startSession) return;
    setInlineAlert(null);
    try {
      const snap = await bridge.startSession();
      setLiveSession(snap);
      setLiveScreenshots([]);
      if (!snap.recording) {
        setInlineAlert({
          text: 'Canlı kayıt başlatılamadı; aktif sekmeyi kontrol edip tekrar dene.',
          tone: 'warn',
        });
        return;
      }
      notify('Canlı kayıt başladı — normal testine devam edebilirsin');
    } catch {
      setInlineAlert({
        text: 'Canlı kayıt başlatılamadı; eklenti iznini veya aktif sekmeyi kontrol et.',
        tone: 'danger',
      });
    }
  }

  async function handleStopLiveSession() {
    if (!bridge.stopSession) return;
    try {
      const snap = await bridge.stopSession();
      setLiveSession(snap);
      notify('Canlı kayıt durduruldu');
    } catch {
      setInlineAlert({ text: 'Kayıt durdurulurken bağlantı hatası oluştu.', tone: 'warn' });
    }
  }

  async function handleCaptureLiveScreenshot() {
    if (!bridge.captureScreenshot) return;
    if (liveScreenshots.length >= MAX_BUNDLE_SCREENSHOTS) {
      notify(`En fazla ${MAX_BUNDLE_SCREENSHOTS} ekran görüntüsü eklenebilir`);
      return;
    }
    setInlineAlert(null);
    setCapturingLive(true);
    try {
      const res = await bridge.captureScreenshot({ addToSession: true });
      const after = await bridge.getSessionState?.().catch(() => undefined);
      if (after) setLiveSession(after);
      if (res.limitReached) {
        notify(`En fazla ${MAX_BUNDLE_SCREENSHOTS} ekran görüntüsü eklenebilir`);
        return;
      }
      if (!res.file) {
        const msg = screenshotIssueMessage(res.issue ?? after?.screenshotIssue) || 'Ekran görüntüsü alınamadı.';
        notify(msg);
        return;
      }
      const capturedFile = res.file;
      lastAppliedShotIdRef.current = capturedFile.id;
      setLiveScreenshots((prev) => {
        if (prev.some((f) => f.id === capturedFile.id)) return prev;
        const next = [...prev, capturedFile];
        notify(`Ekran görüntüsü eklendi (${next.length}/${MAX_BUNDLE_SCREENSHOTS})`);
        return next;
      });
    } catch {
      notify('Ekran görüntüsü alınamadı; tekrar dene');
    } finally {
      setCapturingLive(false);
    }
  }

  async function handleRemoveLiveScreenshot(id: string) {
    if (bridge.removeSessionScreenshot) {
      try {
        const remaining = await bridge.removeSessionScreenshot(id);
        setLiveScreenshots(remaining);
        setLiveSession((prev) => ({ ...prev, screenshotsCount: remaining.length }));
        notify('Ekran görüntüsü kaldırıldı');
        return;
      } catch {
        // yerel listeden yine de çıkar
      }
    }
    setLiveScreenshots((prev) => prev.filter((f) => f.id !== id));
    notify('Ekran görüntüsü kaldırıldı');
  }

  async function handleCaptureBundleScreenshot() {
    if (!bridge.captureScreenshot || !bundle) return;
    if (screenshotFiles.length >= MAX_BUNDLE_SCREENSHOTS) {
      setInlineAlert({
        text: `En fazla ${MAX_BUNDLE_SCREENSHOTS} ekran görüntüsü eklenebilir; öncekilerden birini çıkarıp yenisini ekleyebilirsin.`,
        tone: 'warn',
      });
      return;
    }
    setInlineAlert(null);
    setCapturingLive(true);
    try {
      const res = await bridge.captureScreenshot({ addToSession: false });
      const after = await bridge.getSessionState?.().catch(() => undefined);
      if (after) setLiveSession(after);
      if (!res.file) {
        const msg = screenshotIssueMessage(res.issue ?? after?.screenshotIssue) || 'Ekran görüntüsü alınamadı.';
        setInlineAlert({ text: msg, tone: 'warn' });
        notify(msg);
        return;
      }
      const capturedFile = res.file;
      lastAppliedShotIdRef.current = capturedFile.id;
      let nextCount = screenshotFiles.length + 1;
      setBundle((prev) => {
        if (!prev) return prev;
        const existing = prev.files.filter((f) => f.kind === 'screenshot');
        if (existing.some((f) => f.id === capturedFile.id) || existing.length >= MAX_BUNDLE_SCREENSHOTS) {
          return prev;
        }
        nextCount = existing.length + 1;
        return { ...prev, files: [...prev.files, capturedFile] };
      });
      setSelected((s) => (s.screenshot ? s : { ...s, screenshot: true }));
      notify(`Ekran görüntüsü eklendi (${nextCount}/${MAX_BUNDLE_SCREENSHOTS})`);
    } catch {
      setInlineAlert({ text: 'Ekran görüntüsü alınamadı; tekrar dene.', tone: 'warn' });
    } finally {
      setCapturingLive(false);
    }
  }

  function handleRemoveBundleScreenshot(id: string) {
    if (blurTargetId === id) setBlurTargetId(null);
    setBundle((prev) => (prev ? { ...prev, files: prev.files.filter((f) => f.id !== id) } : prev));
    notify('Ekran görüntüsü çıkarıldı');
  }

  async function handleCaptureLiveBug() {
    if (!bridge.captureBugNow) return;
    setInlineAlert(null);
    setCapturingLive(true);
    try {
      const captured = await bridge.captureBugNow();
      if (!captured) {
        setInlineAlert({
          text: 'Aktif sekmeden bulgu yakalanamadı; dosya bırakarak devam edebilirsin.',
          tone: 'warn',
        });
        return;
      }
      await applyCapturedLiveBundle(captured);
    } catch {
      setInlineAlert({
        text: 'Bulgu yakalama sırasında hata oluştu; tekrar dene veya dosya ekle.',
        tone: 'danger',
      });
    } finally {
      setCapturingLive(false);
    }
  }

  function notify(message: string) {
    setToast(message);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2600);
  }

  const redactionOptions = useMemo<RedactionOptions>(
    () => ({
      enableBuiltinTckn: prefs.enableTckn,
      enableBuiltinIban: prefs.enableIban,
      enableBuiltinCreditCard: prefs.enableCreditCard,
      enableBuiltinJwt: prefs.enableJwt,
      ...(teamConfig?.redaction
        ? {
            enableBuiltinEmail: teamConfig.redaction.enableBuiltinEmail,
            enableBuiltinPhoneTr: teamConfig.redaction.enableBuiltinPhoneTr,
            customRules: teamConfig.redaction.customRules,
          }
        : {}),
    }),
    [
      prefs.enableTckn,
      prefs.enableIban,
      prefs.enableCreditCard,
      prefs.enableJwt,
      teamConfig?.redaction,
    ],
  );

  // Seçili kanıtlara göre filtrelenmiş paket
  const filteredBundle = useMemo<EvidenceBundle | null>(() => {
    if (!bundle) return null;
    return {
      ...bundle,
      steps: selected.steps ? bundle.steps : [],
      networkErrors: selected.errors ? bundle.networkErrors : [],
      consoleErrors: selected.errors ? bundle.consoleErrors : [],
      files: bundle.files.filter((f) =>
        f.kind === 'screenshot' ? selected.screenshot : selected.files,
      ),
    };
  }, [bundle, selected]);

  // Canlı yerel hassas veri maskeleme (her değişiklikte sıfır ağ çağrısıyla güncellenir)
  const redactionResult = useMemo(() => {
    if (!filteredBundle) return null;
    return redactEvidenceBundle(filteredBundle, redactionOptions);
  }, [filteredBundle, redactionOptions]);

  // Adım 1 hata inceleyicisi asla ham (maskelenmemiş) veri göstermez veya panoya kopyalamaz
  const step1MaskedErrors = useMemo(() => {
    if (!bundle) return { networkErrors: [], consoleErrors: [] };
    if (selected.errors && redactionResult) {
      return {
        networkErrors: redactionResult.sanitized.networkErrors,
        consoleErrors: redactionResult.sanitized.consoleErrors,
      };
    }
    if (expanded !== 'errors') return { networkErrors: [], consoleErrors: [] };
    const masked = redactEvidenceBundle(
      { ...bundle, steps: [], files: [], userNote: undefined },
      redactionOptions,
    );
    return {
      networkErrors: masked.sanitized.networkErrors,
      consoleErrors: masked.sanitized.consoleErrors,
    };
  }, [bundle, selected.errors, redactionResult, expanded, redactionOptions]);

  // Araç-agnostik bulgu kaydı (deterministik veya BYO-Chat doğrulamalı)
  const draft = useMemo(() => {
    const base =
      externalDraft ??
      (redactionResult
        ? buildDraftFromBundle(redactionResult.sanitized, redactionResult.report, tone)
        : null);
    if (!base) return null;
    return {
      ...base,
      ...(customTitle !== null ? { title: customTitle } : {}),
      ...(customCategory !== null ? { findingCategory: customCategory } : {}),
    };
  }, [externalDraft, redactionResult, tone, customTitle, customCategory]);

  const screenshotFiles = useMemo(
    () => bundle?.files.filter((f) => f.kind === 'screenshot') ?? [],
    [bundle],
  );
  const sanitizedScreenshots = useMemo(
    () =>
      redactionResult?.sanitized.files.filter((f) => f.kind === 'screenshot' && Boolean(f.dataUrl)) ??
      [],
    [redactionResult],
  );
  const blurTargetFile = useMemo(
    () => (blurTargetId ? screenshotFiles.find((f) => f.id === blurTargetId) ?? null : null),
    [blurTargetId, screenshotFiles],
  );
  const totalBlurredAreas = useMemo(
    () => screenshotFiles.reduce((sum, f) => sum + (f.blurredAreasCount ?? 0), 0),
    [screenshotFiles],
  );
  const sanitizedImageFiles = useMemo(
    () =>
      redactionResult?.sanitized.files.filter(
        (f) => (f.kind === 'screenshot' || f.mimeType.toLowerCase().startsWith('image/')) && Boolean(f.dataUrl),
      ) ?? [],
    [redactionResult],
  );
  const sanitizedImageIdsKey = sanitizedImageFiles.map((f) => f.id).join(',');
  const llmNeedsKey = PROVIDER_PRESETS[prefs.llmProvider].requiresApiKey && !hasLlmKey;
  const aiCanSendScreenshot = sanitizedImageFiles.length > 0 && prefs.llmProvider !== 'ollama' && !llmNeedsKey;
  const aiSendsScreenshot = aiCanSendScreenshot && sendScreenshotToAi;
  const unblurredAiImages = useMemo(
    () => sanitizedImageFiles.filter((f) => (f.blurredAreasCount ?? 0) === 0),
    [sanitizedImageFiles],
  );
  const hasUnblurredAiImage = unblurredAiImages.length > 0;

  // Görsel veya hedef sağlayıcı/adres değiştiğinde önceki görsele/sağlayıcıya verilen rıza taşınmaz
  useEffect(() => {
    setSendScreenshotToAi(false);
  }, [sanitizedImageIdsKey, prefs.llmProvider, prefs.llmEndpoint]);
  const timeline = useMemo(
    () =>
      redactionResult
        ? buildTimeline(redactionResult.sanitized, { max: showAllTimeline ? 200 : 8 })
        : { items: [], hiddenCount: 0 },
    [redactionResult, showAllTimeline],
  );
  const otherFiles = useMemo(
    () => bundle?.files.filter((f) => f.kind !== 'screenshot') ?? [],
    [bundle],
  );

  function startWithSample() {
    const sampleImg = generateSampleScreenshotDataUrl();
    setBundle(createSampleEvidenceBundle(sampleImg));
    resetDraftOverrides();
    setStep(1);
    notify('Örnek vaka yüklendi');
  }

  function handleIngestFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    setInlineAlert(null);

    Array.from(fileList).forEach((file) => {
      if (file.size === 0) {
        setInlineAlert({ text: `"${file.name}" dosyası boş; eklenmedi.`, tone: 'warn' });
        return;
      }
      if (file.type.startsWith('image/')) {
        const reader = new FileReader();
        reader.onerror = () => {
          setInlineAlert({ text: `"${file.name}" görseli okunamadı.`, tone: 'danger' });
        };
        reader.onload = () => {
          // EXIF/GPS/cihaz bilgisi yüklenir yüklenmez silinir (blur yapılmasa da dışarı çıkmaz)
          const dataUrl = stripImageMetadataFromDataUrl(String(reader.result));
          let added = false;
          setBundle((prev) => {
            const base = prev ?? createEmptyBundle('mobile');
            const existingShots = base.files.filter((f) => f.kind === 'screenshot').length;
            if (existingShots >= MAX_BUNDLE_SCREENSHOTS) return base;
            added = true;
            return {
              ...base,
              files: [
                ...base.files,
                {
                  id: newEvidenceId('shot'),
                  name: file.name,
                  mimeType: file.type,
                  sizeBytes: file.size,
                  kind: 'screenshot',
                  dataUrl,
                  blurredAreasCount: 0,
                },
              ],
            };
          });
          if (!added) {
            setInlineAlert({
              text: `En fazla ${MAX_BUNDLE_SCREENSHOTS} ekran görüntüsü eklenebilir; öncekilerden birini çıkarıp yenisini ekleyebilirsin.`,
              tone: 'warn',
            });
            notify(`En fazla ${MAX_BUNDLE_SCREENSHOTS} ekran görüntüsü eklenebilir`);
            return;
          }
          setSelected((s) => (s.screenshot ? s : { ...s, screenshot: true }));
          setStep(1);
          notify(`${file.name} eklendi`);
        };
        reader.readAsDataURL(file);
        return;
      }

      const reader = new FileReader();
      reader.onerror = () => {
        setInlineAlert({ text: `"${file.name}" dosyası okunamadı.`, tone: 'danger' });
      };
      reader.onload = () => {
        const text = String(reader.result);
        ingestTextContent(text, file.name, file.size);
      };
      reader.readAsText(file);
    });
  }

  function ingestTextContent(text: string, filename: string, sizeBytes: number) {
    const resolvedCapture = resolveCaptureSettings(teamConfig?.capture);
    // Ayrıştırma saf fonksiyonda yapılır; hatalar/uyarılar kullanıcıya bildirilir (sessiz düşme yok)
    const result = ingestEvidenceText(text, filename, sizeBytes, {
      noise: {
        ignoredDomains: resolvedCapture.ignoredDomains,
        ignoredExtensions: resolvedCapture.ignoredExtensions,
      },
    });
    if (result.files.length === 0) {
      setInlineAlert({ text: result.notice, tone: 'warn' });
      notify(result.notice);
      return;
    }
    const defaultChannel = result.files.some((f) => f.kind === 'logcat') ? 'mobile' : 'api';
    setBundle((prev) => {
      const base = prev ?? createEmptyBundle(defaultChannel);
      return {
        ...base,
        networkErrors: [...base.networkErrors, ...result.networkErrors],
        consoleErrors: [...base.consoleErrors, ...result.consoleErrors],
        files: [...base.files, ...result.files],
        noiseFilteredCount: base.noiseFilteredCount + result.noiseFilteredCount,
      };
    });
    if (result.level === 'warn') {
      setInlineAlert({ text: result.notice, tone: 'warn' });
    } else {
      setInlineAlert(null);
    }
    notify(result.notice);
    setStep(1);
  }

  // Global ⌘V / Ctrl+V ile ekran görüntüsü veya metin yapıştırma (yalnızca ana akışta)
  useEffect(() => {
    function onPaste(e: ClipboardEvent) {
      if (showSettings || showJiraExportView || blurTargetId !== null || showGuide) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }
      const files = e.clipboardData?.files;
      if (files && files.length > 0) {
        handleIngestFiles(files);
        return;
      }
      const pastedText = e.clipboardData?.getData('text/plain');
      if (pastedText && pastedText.trim().length > 8) {
        ingestTextContent(pastedText, 'pano-kaniti.txt', pastedText.length);
      }
    }
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showSettings, showJiraExportView, blurTargetId, showGuide, teamConfig]);

  async function handleCopySnippet(text: string, successMessage: string): Promise<boolean> {
    const ok = await bridge.copyText(text);
    if (ok) {
      notify(successMessage);
    } else {
      notify('Panoya kopyalanamadı; metni seçip elle kopyalayabilirsin.');
    }
    return ok;
  }

  async function handleGenerateAiDraft() {
    if (!bridge.llm || !filteredBundle) return;
    aiAbortRef.current?.abort();
    const ctrl = new AbortController();
    aiAbortRef.current = ctrl;
    setGeneratingAi(true);
    setAiNotice(null);
    setInlineAlert(null);
    try {
      const res = await bridge.llm.generateDraft({
        provider: prefs.llmProvider,
        endpoint: prefs.llmEndpoint || undefined,
        model: prefs.llmModel || undefined,
        ...(prefs.llmTimeoutSec > 0 ? { timeoutMs: prefs.llmTimeoutSec * 1000 } : {}),
        bundle: filteredBundle,
        redactionOptions,
        tone,
        includeScreenshots: aiSendsScreenshot,
        signal: ctrl.signal,
      });
      if (ctrl.signal.aborted) return;
      // AGENTS.md §3: ekran görüntüsü rızası tek istek içindir; sonraki istekte yeniden açık onay gerekir
      setSendScreenshotToAi(false);
      setExternalDraft(res.draft);
      setCustomTitle(null);
      setCustomCategory(null);
      if (res.usedFallback) {
        // Neden açıkça gösterilir (yanlış model/kota/kesinti ayırt edilebilsin); neden yoksa eski genel metin
        const text = res.fallbackMessage
          ? `${res.fallbackMessage} Yerel taslak kullanıldı.`
          : 'AI yanıt vermedi; yerel taslak kullanıldı.';
        setAiNotice(text);
        notify(text.replace(/\.$/, ''));
      } else {
        setAiNotice(`${PROVIDER_PRESETS[res.providerId].label} ile güncellendi.`);
        notify('Bulgu taslağı AI ile güncellendi');
      }
    } catch (err) {
      if (ctrl.signal.aborted || (err instanceof Error && err.name === 'AbortError')) {
        setAiNotice('AI isteği iptal edildi.');
        notify('AI isteği iptal edildi');
      } else {
        const msg = err instanceof Error ? err.message : 'AI taslağı oluşturulamadı.';
        setInlineAlert({ text: msg, tone: 'warn' });
        notify(msg);
      }
    } finally {
      if (aiAbortRef.current === ctrl) aiAbortRef.current = null;
      setGeneratingAi(false);
    }
  }

  async function handleGenerateSessionSummary(charterTitle: string, signal: AbortSignal) {
    if (!filteredBundle) {
      throw new Error('Özetlenecek aktif kanıt paketi bulunamadı.');
    }
    const notes = filteredBundle.userNote ? [filteredBundle.userNote] : [];
    if (bridge.llm) {
      const res = await bridge.llm.summarizeSession({
        provider: prefs.llmProvider,
        endpoint: prefs.llmEndpoint || undefined,
        model: prefs.llmModel || undefined,
        ...(prefs.llmTimeoutSec > 0 ? { timeoutMs: prefs.llmTimeoutSec * 1000 } : {}),
        charterTitle,
        bundles: [filteredBundle],
        notes,
        redactionOptions,
        signal,
      });
      return {
        report: res.report,
        usedFallback: res.usedFallback,
        ...(res.fallbackMessage ? { fallbackMessage: res.fallbackMessage } : {}),
      };
    }
    const localClient = new ResilientLlmClient(new MockLlmProvider());
    const res = await localClient.summarizeSessionFromRaw(charterTitle, [filteredBundle], notes, {
      redactionOptions,
      signal,
    });
    return { report: res.report, usedFallback: res.usedFallback };
  }

  async function handleCopyDraft() {
    if (!draft) return;
    setInlineAlert(null);
    const text =
      draftView === 'plain'
        ? formatPlainText(draft)
        : draftView === 'json'
          ? formatFindingJson(draft)
          : formatStandardMarkdown(draft);
    const ok = await bridge.copyText(text);
    if (ok) {
      setCopiedDraft(true);
      window.setTimeout(() => setCopiedDraft(false), 2000);
      notify(
        draftView === 'plain'
          ? 'Düz metin bulgu raporu kopyalandı'
          : draftView === 'json'
            ? 'JSON bulgu raporu kopyalandı'
            : 'Markdown bulgu raporu kopyalandı',
      );
    } else {
      const msg = 'Panoya kopyalanamadı; metni seçip elle kopyalayabilirsin.';
      setInlineAlert({ text: msg, tone: 'warn' });
      notify(msg);
    }
  }

  function handleDownloadZip() {
    if (!redactionResult || !draft) return;
    const zipBytes = createEvidenceZip(redactionResult.sanitized, draft, redactionResult.report, {
      includeJiraArtifacts: prefs.showJiraExport,
      redactionOptions,
    });
    bridge.downloadBinary(`qa-evidence-${Date.now()}.zip`, zipBytes, 'application/zip');
    notify('Maskelenmiş kanıt paketi (.zip) indirildi');
  }

  function handleDownloadSampleConfig() {
    const sample: TeamConfig = {
      version: '1.1.0',
      teamName: 'QA Ekibi',
      ...(prefs.showJiraExport
        ? {
            jira: {
              enabled: true,
              target: prefs.jiraTarget,
              baseUrl: prefs.jiraBaseUrl || 'https://jira.kurum.internal',
              ...(prefs.jiraGatewayUrl ? { gatewayUrl: prefs.jiraGatewayUrl } : {}),
              defaultProjectKey: 'PAY',
              defaultIssueType: 'Bug',
              outputFormat: prefs.outputFormat,
              projects: teamConfig?.jira?.projects ?? [],
            },
          }
        : {}),
      llm: {
        provider: prefs.llmProvider,
        mode: 'serverless',
        ...(prefs.llmEndpoint ? { endpoint: prefs.llmEndpoint } : {}),
        ...(prefs.llmModel ? { model: prefs.llmModel } : {}),
        maxImageWidthPx: 1600,
        maxLogChars: 12000,
      },
      // Mevcut takım ayarı varsa korunur (dışa aktarma ayarları sessizce sıfırlamasın)
      capture: teamConfig?.capture ?? {
        ringBufferSteps: DEFAULT_CAPTURE_SETTINGS.ringBufferSteps,
        ringBufferErrors: DEFAULT_CAPTURE_SETTINGS.ringBufferErrors,
        ignoredDomains: DEFAULT_CAPTURE_SETTINGS.ignoredDomains,
        ignoredExtensions: DEFAULT_CAPTURE_SETTINGS.ignoredExtensions,
      },
      redaction: {
        enableBuiltinTckn: prefs.enableTckn,
        enableBuiltinIban: prefs.enableIban,
        enableBuiltinCreditCard: prefs.enableCreditCard,
        enableBuiltinJwt: prefs.enableJwt,
        enableBuiltinEmail: true,
        enableBuiltinPhoneTr: true,
        customRules: [],
      },
    };
    const bytes = new TextEncoder().encode(JSON.stringify(sample, null, 2));
    bridge.downloadBinary('team-config.json', bytes, 'application/json');
    notify('team-config.json indirildi (gizli anahtar içermez)');
  }

  function handleImportConfig(cfg: TeamConfig) {
    setTeamConfig(cfg);
    bridge.saveTeamConfig?.(cfg);
    setPrefs((prev) => ({
      ...prev,
      showJiraExport: cfg.jira ? cfg.jira.enabled : false,
      jiraTarget: cfg.jira?.target ?? prev.jiraTarget,
      jiraBaseUrl: cfg.jira?.baseUrl ?? prev.jiraBaseUrl,
      jiraGatewayUrl: cfg.jira?.gatewayUrl ?? prev.jiraGatewayUrl,
      outputFormat: cfg.jira?.outputFormat ?? prev.outputFormat,
      llmProvider: cfg.llm.provider,
      llmEndpoint: cfg.llm.endpoint ?? prev.llmEndpoint,
      llmModel: cfg.llm.model ?? prev.llmModel,
      enableTckn: cfg.redaction.enableBuiltinTckn,
      enableIban: cfg.redaction.enableBuiltinIban,
      enableCreditCard: cfg.redaction.enableBuiltinCreditCard,
      enableJwt: cfg.redaction.enableBuiltinJwt,
    }));
  }

  async function handleCopyByoPrompt() {
    if (!filteredBundle) return;
    setInlineAlert(null);
    const { fullPrompt, redactionsCount } = buildCopyableByoChatPrompt(filteredBundle, {
      tone,
      redactionOptions,
    });
    const ok = await bridge.copyText(fullPrompt);
    if (ok) {
      setCopiedByo(true);
      window.setTimeout(() => setCopiedByo(false), 2000);
      notify(`Maskelenmiş istem kopyalandı (${redactionsCount} hassas veri temiz)`);
    } else {
      const msg = 'Panoya kopyalanamadı; tarayıcı pano iznini kontrol et.';
      setInlineAlert({ text: msg, tone: 'warn' });
      notify(msg);
    }
  }

  function handleApplyByoResponse() {
    setInlineAlert(null);
    try {
      const parsed = parseByoChatResponse(byoJsonInput);
      setExternalDraft(parsed);
      setCustomTitle(null);
      setByoJsonInput('');
      setShowByoImport(false);
      notify('Sohbetten gelen bulgu taslağı doğrulandı');
    } catch {
      const msg = 'Geçerli taslak JSON biçimi bulunamadı; tam yanıtı yapıştırdığından emin ol.';
      setInlineAlert({ text: msg, tone: 'warn' });
      notify(msg);
    }
  }

  const selectedCount = [
    selected.screenshot && screenshotFiles.length > 0,
    selected.errors && Boolean(bundle && (bundle.networkErrors.length > 0 || bundle.consoleErrors.length > 0)),
    selected.steps && Boolean(bundle && bundle.steps.length > 0),
    selected.files && Boolean(bundle),
  ].filter(Boolean).length;

  const activeErrorCount = (bundle?.networkErrors.length ?? 0) + (bundle?.consoleErrors.length ?? 0);
  const totalRedactions = redactionResult?.report.totalRedactions ?? 0;
  const pasteShortcut = isMacPlatform() ? '⌘V' : 'Ctrl+V';

  function handleNewRecord() {
    lastAppliedCaptureIdRef.current = null;
    lastAppliedShotIdRef.current = null;
    setBundle(null);
    setLiveScreenshots([]);
    void bridge.clearPendingBundle?.(); // saklanan bulgu ve oturum görselleri atılır; yenilemede geri gelmesin
    resetDraftOverrides();
    setStep(1);
  }

  return (
    <div className="qc-app">
      {/* Gizli dosya seçici */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="image/*,.har,.json,.txt,.log,.curl"
        style={{ display: 'none' }}
        onChange={(e) => {
          handleIngestFiles(e.target.files);
          e.target.value = '';
        }}
      />
      {/* Yalnızca görsel ekleme seçicisi (Adım 1 "+ Görsel Ekle") */}
      <input
        ref={imageInputRef}
        type="file"
        multiple
        accept="image/*"
        style={{ display: 'none' }}
        onChange={(e) => {
          handleIngestFiles(e.target.files);
          e.target.value = '';
        }}
      />

      {/* 1. YALIN ÜST ÇUBUK — marka mührü + aynı hiza rayı */}
      <AppHeader
        hasBundle={bundle !== null}
        showSettings={showSettings}
        showJiraExportView={showJiraExportView}
        extensionRecording={bridge.mode === 'extension' && liveSession.recording}
        liveStartedAt={liveSession.startedAt}
        onStopLive={handleStopLiveSession}
        onNewRecord={handleNewRecord}
        onOpenGuide={() => setShowGuide(true)}
        onToggleSettings={() => setShowSettings((prev) => !prev)}
      />

      {/* 2. SAKİN 3 ADIMLI İLERLEME ÇUBUĞU (Semantik <ol> listesi — Dalga 4.8) */}
      {bundle && !showSettings && !showJiraExportView && (
        <FlowStepper step={step} onStepChange={setStep} />
      )}

      {/* 3. ANA İÇERİK */}
      <main className="qc-main">
        {inlineAlert && !showSettings && !showJiraExportView && (
          <div
            className={`qc-inline-alert ${inlineAlert.tone === 'danger' ? 'is-danger' : ''}`}
            role="alert"
            style={{ marginBottom: 16 }}
          >
            <span>{inlineAlert.text}</span>
            <button
              type="button"
              className="qc-link-btn"
              onClick={() => setInlineAlert(null)}
              aria-label="Uyarıyı kapat"
            >
              Kapat
            </button>
          </div>
        )}
        {showSettings ? (
          <SettingsView
            bridge={bridge}
            prefs={prefs}
            onChangePrefs={setPrefs}
            onBack={() => setShowSettings(false)}
            onNotify={notify}
            onDownloadConfig={handleDownloadSampleConfig}
            onImportConfig={handleImportConfig}
            onOpenGuide={() => setShowGuide(true)}
          />
        ) : showJiraExportView && redactionResult && draft ? (
          <JiraExportView
            bridge={bridge}
            prefs={prefs}
            sanitizedBundle={redactionResult.sanitized}
            redactionReport={redactionResult.report}
            draft={draft}
            projects={teamConfig?.jira?.projects}
            onRememberJiraTarget={(jiraProjectKey, jiraIssueType) =>
              setPrefs((prev) => ({ ...prev, jiraProjectKey, jiraIssueType }))
            }
            onBack={() => setShowJiraExportView(false)}
            onOpenSettings={() => {
              setShowJiraExportView(false);
              setShowSettings(true);
            }}
            onStartNew={() => {
              lastAppliedCaptureIdRef.current = null;
              lastAppliedShotIdRef.current = null;
              setBundle(null);
              setLiveScreenshots([]);
              void bridge.clearPendingBundle?.();
              setCustomTitle(null);
              setCustomCategory(null);
              setExternalDraft(null);
              setShowJiraExportView(false);
              setStep(1);
            }}
            onNotify={notify}
          />
        ) : !bundle ? (
          /* İLK AÇILIŞ (420px tek kolon / 1280px iki kolon) */
          <OnboardingView
            isExtension={bridge.mode === 'extension'}
            liveSession={liveSession}
            liveScreenshots={liveScreenshots}
            capturingLive={capturingLive}
            onCaptureScreenshot={bridge.captureScreenshot ? handleCaptureLiveScreenshot : undefined}
            onFocusTab={bridge.focusRecordedTab ? () => void bridge.focusRecordedTab?.() : undefined}
            onRemoveScreenshot={handleRemoveLiveScreenshot}
            onCaptureBug={handleCaptureLiveBug}
            onStopLive={handleStopLiveSession}
            onStartLive={handleStartLiveSession}
            isDragOver={isDragOver}
            onDragOverChange={setIsDragOver}
            onFilesDropped={handleIngestFiles}
            onOpenFilePicker={() => fileInputRef.current?.click()}
            pasteShortcut={pasteShortcut}
            onStartSample={startWithSample}
          />
        ) : (
          /* AKTİF 3 ADIMLI AKIŞ */
          <div className="qc-grid has-aside">
            <div className="qc-stack">
              {/* -------------------- ADIM 1: YAKALA -------------------- */}
              {step === 1 && (
                <CaptureStep
                  bundle={bundle}
                  selected={selected}
                  onSelectedChange={setSelected}
                  screenshotFiles={screenshotFiles}
                  otherFiles={otherFiles}
                  activeErrorCount={activeErrorCount}
                  maskedErrors={step1MaskedErrors}
                  expanded={expanded}
                  onExpandedChange={setExpanded}
                  canCaptureViaExtension={bridge.mode === 'extension' && Boolean(bridge.captureScreenshot)}
                  capturingLive={capturingLive}
                  onCaptureScreenshot={() => void handleCaptureBundleScreenshot()}
                  onRemoveScreenshot={handleRemoveBundleScreenshot}
                  onAddImage={() => imageInputRef.current?.click()}
                  onAddFile={() => fileInputRef.current?.click()}
                  onBlurTarget={setBlurTargetId}
                  onCopySnippet={(text, label) => void handleCopySnippet(text, label)}
                  setBundle={setBundle}
                  notify={notify}
                  showPasteBox={showPasteBox}
                  onShowPasteBoxChange={setShowPasteBox}
                  pasteInput={pasteInput}
                  onPasteInputChange={setPasteInput}
                  onIngestText={ingestTextContent}
                />
              )}

              {/* -------------------- ADIM 2: KONTROL ET (GİZLİLİK) -------------------- */}
              {step === 2 && redactionResult && (
                <PrivacyReviewStep
                  report={redactionResult.report}
                  totalRedactions={totalRedactions}
                  screenshotFiles={screenshotFiles}
                  screenshotSelected={selected.screenshot}
                  totalBlurredAreas={totalBlurredAreas}
                  redactionCategoryFilter={redactionCategoryFilter}
                  onCategoryFilterChange={setRedactionCategoryFilter}
                  onBlurTarget={setBlurTargetId}
                />
              )}

              {/* -------------------- ADIM 3: BULGU KAYDI (ARAÇ-AGNOSTİK BİTİŞ) -------------------- */}
              {step === 3 && draft && redactionResult && (
                <>
                  <div>
                    <h1 className="qc-page-title">Bulgu kaydı</h1>
                    <p className="qc-page-sub">
                      Başlık, biçim ve yazım tonunu düzenle; raporu kopyala veya .zip indir.
                    </p>
                  </div>

                  <div className="qc-card qc-report">
                    <div className="qc-report-fields">
                      <div>
                        <label className="qc-label" htmlFor="draft-title">
                          Bulgu Başlığı
                        </label>
                        <input
                          id="draft-title"
                          className="qc-input"
                          value={draft.title}
                          onChange={(e) => setCustomTitle(e.target.value)}
                        />
                      </div>
                      <div>
                        <label className="qc-label" htmlFor="draft-category">
                          Bulgu Türü
                        </label>
                        <select
                          id="draft-category"
                          className="qc-select"
                          value={draft.findingCategory}
                          onChange={(e) => setCustomCategory(e.target.value as FindingCategory)}
                        >
                          {(Object.entries(FINDING_CATEGORY_LABELS) as [FindingCategory, string][]).map(
                            ([catKey, catLabel]) => (
                              <option key={catKey} value={catKey}>
                                {catLabel}
                              </option>
                            ),
                          )}
                        </select>
                      </div>
                    </div>

                    <ViewTabs
                      label="Görünüm biçimi"
                      idBase="report-view"
                      value={draftView}
                      options={REPORT_VIEWS}
                      onChange={setDraftView}
                    />

                    <div className="qc-report-body" {...tabPanelProps('report-view', draftView)}>
                      <div className="qc-report-tools">
                        <span className="qc-report-tools-label">Yazım tonu</span>
                        <div className="qc-seg" role="group" aria-label="Yazım tonu">
                          {(
                            [
                              ['standard', 'Standart'],
                              ['short', 'Kısa'],
                              ['technical', 'Teknik'],
                            ] as const
                          ).map(([k, lbl]) => (
                            <button
                              key={k}
                              type="button"
                              aria-pressed={tone === k}
                              onClick={() => {
                                setExternalDraft(null);
                                setTone(k);
                              }}
                            >
                              {lbl}
                            </button>
                          ))}
                        </div>
                      </div>

                      {prefs.llmProvider === 'byo-chat' && (
                        <ByoChatPanel
                          copied={copiedByo}
                          showImport={showByoImport}
                          onToggleImport={() => setShowByoImport((v) => !v)}
                          jsonInput={byoJsonInput}
                          onJsonChange={setByoJsonInput}
                          onCopyPrompt={handleCopyByoPrompt}
                          onApply={handleApplyByoResponse}
                        />
                    )}

                      {bridge.llm &&
                        prefs.llmProvider !== 'mock' &&
                        prefs.llmProvider !== 'byo-chat' && (
                        <AiAssistPanel
                          providerLabel={PROVIDER_PRESETS[prefs.llmProvider].label}
                          needsKey={llmNeedsKey}
                          generating={generatingAi}
                          hasExternalDraft={externalDraft !== null}
                          aiNotice={aiNotice}
                          canSendScreenshot={aiCanSendScreenshot}
                          sendScreenshot={sendScreenshotToAi}
                          onSendScreenshotChange={setSendScreenshotToAi}
                          sendsScreenshot={aiSendsScreenshot}
                          sanitizedImageCount={sanitizedImageFiles.length}
                          hasUnblurredImage={hasUnblurredAiImage}
                          unblurredImageCount={unblurredAiImages.length}
                          firstUnblurredImageId={unblurredAiImages[0]?.id}
                          onOpenSettings={() => setShowSettings(true)}
                          onCancel={() => aiAbortRef.current?.abort()}
                          onGenerate={() => void handleGenerateAiDraft()}
                          onRevertToLocal={() => {
                            setExternalDraft(null);
                            setAiNotice(null);
                            notify('Yerel taslağa dönüldü');
                          }}
                          onBlurTarget={setBlurTargetId}
                        />
                        )}

                      <DraftReportBody
                        draft={draft}
                        draftView={draftView}
                        showTechJson={showTechJson}
                        onToggleTechJson={() => setShowTechJson((v) => !v)}
                        onCopySnippet={(text, message) => void handleCopySnippet(text, message)}
                      />
                    </div>
                  </div>

                  <EvidenceCard
                    screenshots={sanitizedScreenshots}
                    onHideAreas={sanitizedScreenshots.length > 0 ? (id) => setBlurTargetId(id) : undefined}
                    facts={{
                      network: redactionResult.sanitized.networkErrors.length,
                      console: redactionResult.sanitized.consoleErrors.length,
                      steps: redactionResult.sanitized.steps.length,
                    }}
                  />

                  <TimelineView
                    items={timeline.items}
                    hiddenCount={timeline.hiddenCount}
                    expanded={showAllTimeline}
                    onToggleExpand={
                      timeline.hiddenCount > 0 || showAllTimeline
                        ? () => setShowAllTimeline((v) => !v)
                        : undefined
                    }
                  />

                  {/* İsteğe Bağlı Keşif Oturumu Özeti (SessionReport — varsayılan kapalı) */}
                  <SessionSummaryCard
                    defaultCharter={draft.title}
                    providerLabel={PROVIDER_PRESETS[prefs.llmProvider].label}
                    onGenerate={handleGenerateSessionSummary}
                    onCopyMarkdown={(md) => handleCopySnippet(md, 'Keşif oturumu özeti kopyalandı')}
                  />

                  {/* İsteğe Bağlı Jira Aktarım Geçişi (Jira kullanmayanlar burada süreci bitirir) */}
                  {prefs.showJiraExport && (
                    <div className="qc-card qc-card-pad qc-handoff-row">
                      <div>
                        <div className="qc-row-title">Jira&apos;ya aktar (isteğe bağlı)</div>
                        <div className="qc-row-meta">
                          Proje ve bulgu türüne göre zorunlu alanları doldurup kayıt aç veya Wiki kopyala.
                        </div>
                      </div>
                      <button
                        type="button"
                        className="qc-btn qc-btn-sm"
                        onClick={() => setShowJiraExportView(true)}
                      >
                        Jira&apos;ya Aktar <ArrowRight size={13} />
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* GENİŞ EKRAN SAĞ ÖZET PANELİ (Sakin, zengin canlı paket özeti) */}
            <BundleSummaryAside
              bundle={bundle}
              step={step}
              selectedCount={selectedCount}
              activeErrorCount={activeErrorCount}
              totalRedactions={totalRedactions}
              screenshotCount={screenshotFiles.length}
              totalBlurredAreas={totalBlurredAreas}
              findingCategory={draft?.findingCategory}
            />
          </div>
        )}
      </main>

      {/* 4. YAPIŞKAN ALT ÇUBUK — Her adımda en fazla 1 birincil + 1 ikincil aksiyon */}
      {bundle && !showSettings && !showJiraExportView && (
        <FlowFooter
          step={step}
          selectedCount={selectedCount}
          copiedDraft={copiedDraft}
          draftView={draftView}
          onStepChange={setStep}
          onDownloadZip={handleDownloadZip}
          onCopyDraft={handleCopyDraft}
        />
      )}

      {/* ODAKLI GÖRSEL BLUR MODALI */}
      {blurTargetId && blurTargetFile?.dataUrl && (
        <BlurTargetModal
          targetId={blurTargetId}
          imageDataUrl={blurTargetFile.dataUrl}
          setBundle={setBundle}
          onClose={() => setBlurTargetId(null)}
          notify={notify}
        />
      )}

      {/* KULLANIM KILAVUZU MODALI */}
      {showGuide && <GuideModal mode={bridge.mode} onClose={() => setShowGuide(false)} />}

      {/* Kalıcı aria-live bölgesi: ekran okuyucular toast değişimlerini kaçırmaz (Dalga 4.4) */}
      <div className="qc-toast-region" role="status" aria-live="polite" aria-atomic="true">
        {toast ? <div className="qc-toast">{toast}</div> : null}
      </div>
    </div>
  );
}
