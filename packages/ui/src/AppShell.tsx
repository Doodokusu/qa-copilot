import { useEffect, useMemo, useRef, useState, type SetStateAction } from 'react';
import {
  Activity,
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Circle,
  CircleHelp,
  Copy,
  Download,
  EyeOff,
  FilePlus,
  FilePlus2,
  Image,
  Lock,
  MousePointerClick,
  Paperclip,
  Settings,
  ShieldCheck,
  Sparkles,
  Square,
  Upload,
  X,
} from 'lucide-react';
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
import { BlurModal } from './components/BlurModal.js';
import { GuideModal } from './components/GuideModal.js';
import { EvidenceCard } from './components/EvidenceCard.js';
import {
  NetworkErrorInspector,
  StepTimelineList,
  formatRedactionCategory,
} from './components/EvidenceInspectors.js';
import { HelpTip } from './components/HelpTip.js';
import { LiveBadge } from './components/LiveBadge.js';
import { LiveSessionPanel } from './components/LiveSessionPanel.js';
import { JiraExportView } from './components/JiraExportView.js';
import { SessionSummaryCard } from './components/SessionSummaryCard.js';
import { SettingsView } from './components/SettingsView.js';
import { StateView } from './components/StateView.js';
import { TimelineView } from './components/TimelineView.js';
import { ViewTabs, tabPanelProps } from './components/ViewTabs.js';
import { buildTimeline } from './timeline.js';

export interface AppShellProps {
  bridge: HostBridge;
  initialBundle?: EvidenceBundle | null;
}

type FlowStep = 1 | 2 | 3;
type DraftViewMode = 'preview' | 'markdown' | 'plain' | 'json';

/**
 * Checkbox satırının herhangi bir boş yerine veya açıklamasına tıklanınca seçimi tersler;
 * içindeki buton/bağlantı/girdi/etiket tıklamalarına müdahale etmez (çift tetiklenme yok).
 */
function handleSelectableRowClick(e: React.MouseEvent<HTMLDivElement>, toggle: () => void): void {
  const target = e.target as HTMLElement | null;
  if (target?.closest('button, a, input, label, textarea, select, [role="button"], .qc-detail-panel')) return;
  toggle();
}

const REPORT_VIEWS = [
  ['preview', 'Önizleme'],
  ['markdown', 'Markdown'],
  ['plain', 'Düz Metin'],
  ['json', 'JSON'],
] as const;

const CHANNEL_LABEL_TR: Record<'web' | 'mobile' | 'api', string> = {
  web: 'Web',
  mobile: 'Mobil',
  api: 'API',
};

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
  const [selected, setSelected] = useState({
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
      <header className={`qc-header ${bundle && !showSettings ? 'has-bundle' : ''}`}>
        <div className="qc-header-inner">
          <div className="qc-brand">
            <span className="qc-brand-mark" aria-hidden="true">
              <svg width="26" height="26" viewBox="0 0 26 26" fill="none">
                <circle cx="13" cy="13" r="11" stroke="currentColor" strokeWidth="2" />
                <path
                  d="M4 14.5h4.5l2-5 3.2 9 2.3-6H22"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </span>
            <span>QA Co-Pilot</span>
          </div>

          <div className="qc-header-actions">
            {bridge.mode === 'extension' && liveSession.recording && !(!bundle && !showSettings && !showJiraExportView) && (
              <div className="qc-live-group">
                <LiveBadge startedAt={liveSession.startedAt} />
                <button
                  type="button"
                  className="qc-live-stop"
                  aria-label="Canlı kaydı durdur"
                  title="Canlı kaydı durdur"
                  onClick={handleStopLiveSession}
                >
                  <Square size={12} fill="currentColor" aria-hidden="true" />
                </button>
              </div>
            )}
            {bundle && !showSettings && (
              <button
                type="button"
                className="qc-btn qc-btn-sm qc-btn-ghost qc-btn-collapse"
                aria-label="Yeni Kayıt"
                title="Yeni Kayıt"
                onClick={() => {
                  lastAppliedCaptureIdRef.current = null;
                  lastAppliedShotIdRef.current = null;
                  setBundle(null);
                  setLiveScreenshots([]);
                  void bridge.clearPendingBundle?.(); // saklanan bulgu ve oturum görselleri atılır; yenilemede geri gelmesin
                  resetDraftOverrides();
                  setStep(1);
                }}
              >
                <FilePlus2 size={20} aria-hidden="true" />
                <span className="qc-btn-label">Yeni Kayıt</span>
              </button>
            )}
            {!(bridge.mode === 'extension' && liveSession.recording && !(!bundle && !showSettings && !showJiraExportView)) && (
              <button
                type="button"
                className="qc-btn qc-btn-sm qc-btn-ghost qc-btn-collapse"
                aria-label="Kullanım Kılavuzu"
                title="Kullanım Kılavuzu"
                aria-haspopup="dialog"
                onClick={() => setShowGuide(true)}
              >
                <CircleHelp size={20} aria-hidden="true" />
                <span className="qc-btn-label">Kılavuz</span>
              </button>
            )}
            <button
              type="button"
              className="qc-btn qc-btn-sm qc-btn-ghost qc-btn-collapse"
              aria-label="Ayarlar"
              title="Ayarlar"
              aria-pressed={showSettings}
              onClick={() => setShowSettings((prev) => !prev)}
            >
              <Settings size={20} aria-hidden="true" />
              <span className="qc-btn-label">Ayarlar</span>
            </button>
          </div>
        </div>
      </header>

      {/* 2. SAKİN 3 ADIMLI İLERLEME ÇUBUĞU (Semantik <ol> listesi — Dalga 4.8) */}
      {bundle && !showSettings && !showJiraExportView && (
        <nav className="qc-stepper" aria-label="Bulgu kaydı adımları">
          <ol className="qc-stepper-inner">
            {(
              [
                [1, 'Yakala'],
                [2, 'Kontrol Et'],
                [3, 'Bulgu Kaydı'],
              ] as const
            ).map(([num, label], idx) => (
              <li key={num} className={`qc-stepper-li ${num < step ? 'is-done' : ''}`}>
                {idx > 0 && (
                  <span className="qc-step-sep" aria-hidden="true">
                    /
                  </span>
                )}
                <button
                  type="button"
                  className={`qc-step-item ${num < step ? 'is-done' : ''}`}
                  aria-current={step === num ? 'step' : undefined}
                  onClick={() => setStep(num)}
                >
                  <span className="qc-step-num" aria-hidden="true">
                    {num < step ? <Check size={11} /> : num}
                  </span>
                  <span>{label}</span>
                  {num < step && <span className="qc-sr-only"> (tamamlandı)</span>}
                </button>
              </li>
            ))}
          </ol>
        </nav>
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
          <section className="qc-onboarding" aria-labelledby="start-heading">
            <div className="qc-onboarding-main">
              <div>
                <h1 id="start-heading" className="qc-page-title">
                  {bridge.mode === 'extension' && liveSession.recording
                    ? 'Canlı test kaydı sürüyor'
                    : 'Yeni bulgu kaydı oluştur'}
                </h1>
                <p className="qc-page-sub">
                  {bridge.mode === 'extension' && liveSession.recording
                    ? 'İstediğin kadar ekran görüntüsü ekle; hazır olunca bulguyu incele.'
                    : bridge.mode === 'extension'
                      ? 'Aktif sekmede sessiz kayıt başlat veya dosya bırak.'
                      : 'Ekran görüntüsü veya log bırak, gerisini biz hazırlayalım.'}
                </p>
              </div>

              {bridge.mode === 'extension' &&
                (liveSession.recording ? (
                  <LiveSessionPanel
                    session={liveSession}
                    screenshots={liveScreenshots}
                    maxScreenshots={MAX_BUNDLE_SCREENSHOTS}
                    capturing={capturingLive}
                    onCaptureScreenshot={bridge.captureScreenshot ? handleCaptureLiveScreenshot : undefined}
                    onRemoveScreenshot={handleRemoveLiveScreenshot}
                    onCapture={handleCaptureLiveBug}
                    onStop={handleStopLiveSession}
                    onFocusTab={bridge.focusRecordedTab ? () => void bridge.focusRecordedTab?.() : undefined}
                  />
                ) : (
                  <button type="button" className="qc-btn qc-btn-primary qc-btn-lg" onClick={handleStartLiveSession}>
                    <Circle size={14} aria-hidden="true" /> Aktif Sekmede Kaydı Başlat
                  </button>
                ))}

              <div
                className={`qc-dropzone ${isDragOver ? 'is-dragover' : ''}`}
                role="button"
                tabIndex={0}
                onClick={() => fileInputRef.current?.click()}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragOver(true);
                }}
                onDragLeave={() => setIsDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragOver(false);
                  handleIngestFiles(e.dataTransfer.files);
                }}
              >
                                <span className="qc-dropzone-icon" aria-hidden="true">
                  <Upload size={18} />
                </span>
                <span className="qc-dropzone-title">
                  Dosya seç, buraya bırak veya {pasteShortcut} ile yapıştır
                </span>
                <span className="qc-dropzone-hint">Ekran görüntüsü (PNG/JPG), ağ kaydı (HAR), cURL veya mobil log</span>
              </div>

              <div style={{ display: 'flex', justifyContent: 'center' }}>
                <button type="button" className="qc-btn" onClick={startWithSample}>
                  Örnek vakayla dene
                </button>
              </div>

              <div className="qc-steps-hint">1. Yakala · 2. Gizliliği kontrol et · 3. Paylaş</div>

              {/* Canlı kayıt panelinde aynı güvence zaten var; iki kez söylenmez */}
              {!(bridge.mode === 'extension' && liveSession.recording) && (
                <div className="qc-trust-line">
                  <Lock size={13} aria-hidden="true" />
                  <span>Hassas veriler bilgisayarından çıkmadan otomatik maskelenir.</span>
                </div>
              )}
            </div>

            <aside className="qc-onboarding-aside" aria-label="Rehber özeti">
              <div className="qc-card qc-card-pad qc-stack" style={{ gap: 14 }}>
                <h2 className="qc-section-kicker" style={{ margin: 0 }}>
                  Nasıl işler?
                </h2>
                <ol className="qc-workbench-list">
                  <li className="qc-workbench-step">
                    <span className="qc-workbench-idx" aria-hidden="true">
                      1
                    </span>
                    <div>
                      <div className="qc-row-title">Kanıtı topla</div>
                      <div className="qc-row-meta">Ekran görüntüsü, ağ kaydı, cURL veya cihaz logu ekle.</div>
                    </div>
                  </li>
                  <li className="qc-workbench-step">
                    <span className="qc-workbench-idx" aria-hidden="true">
                      2
                    </span>
                    <div>
                      <div className="qc-row-title">Gizliliği doğrula</div>
                      <div className="qc-row-meta">Hassas alanları görsel gizleme ve yerel kurallarla temizle.</div>
                    </div>
                  </li>
                  <li className="qc-workbench-step">
                    <span className="qc-workbench-idx" aria-hidden="true">
                      3
                    </span>
                    <div>
                      <div className="qc-row-title">Raporu paylaş</div>
                      <div className="qc-row-meta">Markdown, düz metin, JSON veya maskelenmiş .zip indir.</div>
                    </div>
                  </li>
                </ol>
                <div className="qc-aside-sub">
                  <span className="qc-section-kicker" style={{ margin: 0 }}>
                    Kabul edilen biçimler
                  </span>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 4 }}>
                    <span className="qc-pill">PNG/JPG</span>
                    <span className="qc-pill">HAR</span>
                    <span className="qc-pill">cURL</span>
                    <span className="qc-pill">Logcat / iOS</span>
                  </div>
                </div>
              </div>
            </aside>
          </section>
        ) : (
          /* AKTİF 3 ADIMLI AKIŞ */
          <div className="qc-grid has-aside">
            <div className="qc-stack">
              {/* -------------------- ADIM 1: YAKALA -------------------- */}
              {step === 1 && (
                <>
                  <div>
                    <h1 className="qc-page-title">Pakete dahil edilecek kanıtları seç</h1>
                    <p className="qc-page-sub">İstemiyorsan işaretini kaldır veya yeni dosya ekle.</p>
                  </div>

                  <div className="qc-card">
                    {/* Ekran görüntüleri */}
                    <div
                      className={`qc-list-row is-selectable ${!selected.screenshot ? 'is-unchecked' : ''}`}
                      onClick={(e) =>
                        handleSelectableRowClick(e, () =>
                          setSelected((s) => ({ ...s, screenshot: !s.screenshot })),
                        )
                      }
                    >
                      <input
                        id="chk-screenshot"
                        type="checkbox"
                        className="qc-checkbox"
                        checked={selected.screenshot}
                        onChange={(e) => setSelected((s) => ({ ...s, screenshot: e.target.checked }))}
                      />
                      <div className="qc-row-main">
                        <div className="qc-row-head">
                          <label htmlFor="chk-screenshot" className="qc-row-title" style={{ cursor: 'pointer' }}>
                            <span className="qc-icon-well" aria-hidden="true">
                              <Image size={13} strokeWidth={1.8} />
                            </span>
                            {screenshotFiles.length > 1
                              ? `Ekran Görüntüleri (${screenshotFiles.length})`
                              : 'Ekran Görüntüsü'}
                          </label>
                          {bridge.mode === 'extension' && bridge.captureScreenshot ? (
                            <button
                              type="button"
                              className="qc-link-btn"
                              disabled={capturingLive || screenshotFiles.length >= MAX_BUNDLE_SCREENSHOTS}
                              onClick={() => void handleCaptureBundleScreenshot()}
                            >
                              {capturingLive ? 'Çekiliyor...' : '+ Görüntü çek'}
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="qc-link-btn"
                              disabled={screenshotFiles.length >= MAX_BUNDLE_SCREENSHOTS}
                              onClick={() => imageInputRef.current?.click()}
                            >
                              + Görsel Ekle
                            </button>
                          )}
                        </div>
                        {screenshotFiles.length === 0 ? (
                          <div className="qc-row-meta">Henüz ekran görüntüsü eklenmedi.</div>
                        ) : !selected.screenshot ? (
                          <div className="qc-row-meta">
                            {screenshotFiles.length === 1
                              ? screenshotFiles[0]!.name
                              : `${screenshotFiles.length} ekran görüntüsü pakete dahil edilmedi`}
                          </div>
                        ) : (
                          <div className="qc-shot-list">
                            {screenshotFiles.map((shot, idx) => (
                              <div className="qc-thumb-row" key={shot.id}>
                                {shot.dataUrl && (
                                  <img
                                    src={shot.dataUrl}
                                    alt={
                                      screenshotFiles.length > 1
                                        ? `Ekran görüntüsü ${idx + 1}`
                                        : 'Yakalanan ekran görüntüsü'
                                    }
                                    className="qc-thumb"
                                  />
                                )}
                                <div className="qc-thumb-info">
                                  <span className="qc-mono qc-thumb-name" title={shot.name}>
                                    {screenshotFiles.length > 1 ? `${idx + 1}. ` : ''}
                                    {shot.name}
                                  </span>
                                  {shot.blurredAreasCount ? (
                                    <span className="qc-pill is-safe">
                                      {shot.blurredAreasCount} alan gizlendi
                                    </span>
                                  ) : (
                                    <span className="qc-row-meta" style={{ marginTop: 0 }}>
                                      Görseldeki yazı otomatik maskelenmez.
                                    </span>
                                  )}
                                  <div className="qc-thumb-actions">
                                    {shot.dataUrl && (
                                      <button
                                        type="button"
                                        className="qc-link-btn"
                                        aria-label={
                                          screenshotFiles.length > 1
                                            ? shot.blurredAreasCount
                                              ? `Görsel ${idx + 1}: gizlenen alanları düzenle`
                                              : `Görsel ${idx + 1}: alan gizle`
                                            : shot.blurredAreasCount
                                              ? 'Gizlenen alanları düzenle'
                                              : 'Görselde alan gizle'
                                        }
                                        onClick={() => setBlurTargetId(shot.id)}
                                      >
                                        {shot.blurredAreasCount ? 'Alanı düzenle' : 'Alan gizle'}
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      className="qc-link-btn"
                                      aria-label={
                                        screenshotFiles.length > 1
                                          ? `Görsel ${idx + 1} çıkar`
                                          : 'Ekran görüntüsünü çıkar'
                                      }
                                      onClick={() => handleRemoveBundleScreenshot(shot.id)}
                                    >
                                      Çıkar
                                    </button>
                                  </div>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Hata kayıtları */}
                    <div
                      className={`qc-list-row is-selectable ${!selected.errors ? 'is-unchecked' : ''}`}
                      onClick={(e) =>
                        handleSelectableRowClick(e, () =>
                          setSelected((s) => ({ ...s, errors: !s.errors })),
                        )
                      }
                    >
                      <input
                        id="chk-errors"
                        type="checkbox"
                        className="qc-checkbox"
                        checked={selected.errors}
                        onChange={(e) => setSelected((s) => ({ ...s, errors: e.target.checked }))}
                      />
                      <div className="qc-row-main">
                        <div className="qc-row-head">
                          <label htmlFor="chk-errors" className="qc-row-title" style={{ cursor: 'pointer' }}>
                            <span className="qc-icon-well" aria-hidden="true">
                              <Activity size={13} strokeWidth={1.8} />
                            </span>
                            Ağ &amp; Console Hataları
                          </label>
                          {activeErrorCount > 0 && (
                            <button
                              type="button"
                              className="qc-link-btn"
                              aria-expanded={expanded === 'errors'}
                              aria-label={
                                expanded === 'errors'
                                  ? 'Ağ ve konsol hatalarını gizle'
                                  : 'Ağ ve konsol hatalarını incele'
                              }
                              onClick={() => setExpanded(expanded === 'errors' ? null : 'errors')}
                            >
                              {expanded === 'errors' ? 'Gizle' : 'İncele'}
                            </button>
                          )}
                        </div>
                        <div className="qc-row-meta">
                          {activeErrorCount} hata yakalandı
                          {bundle.noiseFilteredCount > 0
                            ? ` (${bundle.noiseFilteredCount} normal kayıt elendi)`
                            : ''}
                        </div>
                        {expanded === 'errors' && (
                          <NetworkErrorInspector
                            networkErrors={step1MaskedErrors.networkErrors}
                            consoleErrors={step1MaskedErrors.consoleErrors}
                            onCopyText={(text, label) => {
                              void handleCopySnippet(text, label);
                            }}
                          />
                        )}
                      </div>
                    </div>

                    {/* Kullanıcı adımları */}
                    <div
                      className={`qc-list-row is-selectable ${!selected.steps ? 'is-unchecked' : ''}`}
                      onClick={(e) =>
                        handleSelectableRowClick(e, () =>
                          setSelected((s) => ({ ...s, steps: !s.steps })),
                        )
                      }
                    >
                      <input
                        id="chk-steps"
                        type="checkbox"
                        className="qc-checkbox"
                        checked={selected.steps}
                        onChange={(e) => setSelected((s) => ({ ...s, steps: e.target.checked }))}
                      />
                      <div className="qc-row-main">
                        <div className="qc-row-head">
                          <label htmlFor="chk-steps" className="qc-row-title" style={{ cursor: 'pointer' }}>
                            <span className="qc-icon-well" aria-hidden="true">
                              <MousePointerClick size={13} strokeWidth={1.8} />
                            </span>
                            Kullanıcı Adımları
                          </label>
                          {bundle.steps.length > 0 && (
                            <button
                              type="button"
                              className="qc-link-btn"
                              aria-expanded={expanded === 'steps'}
                              aria-label={
                                expanded === 'steps'
                                  ? 'Kullanıcı adımlarını gizle'
                                  : 'Kullanıcı adımlarını incele'
                              }
                              onClick={() => setExpanded(expanded === 'steps' ? null : 'steps')}
                            >
                              {expanded === 'steps' ? 'Gizle' : 'İncele'}
                            </button>
                          )}
                        </div>
                        <div className="qc-row-meta">
                          {bundle.steps.length > 0
                            ? `${bundle.steps.length} adım kaydedildi (şifre alanları okunmaz)`
                            : 'Otomatik adım yok; not veya dosya üzerinden özetlenir.'}
                        </div>
                        {expanded === 'steps' && (
                          <StepTimelineList
                            steps={bundle.steps}
                            onRemoveStep={(stepId) => {
                              setBundle((prev) =>
                                prev
                                  ? { ...prev, steps: prev.steps.filter((item) => item.id !== stepId) }
                                  : prev,
                              );
                              notify('Adım paketten çıkarıldı');
                            }}
                          />
                        )}
                      </div>
                    </div>

                    {/* Ortam & Ek Dosyalar */}
                    <div
                      className={`qc-list-row is-selectable ${!selected.files ? 'is-unchecked' : ''}`}
                      onClick={(e) =>
                        handleSelectableRowClick(e, () =>
                          setSelected((s) => ({ ...s, files: !s.files })),
                        )
                      }
                    >
                      <input
                        id="chk-files"
                        type="checkbox"
                        className="qc-checkbox"
                        checked={selected.files}
                        onChange={(e) => setSelected((s) => ({ ...s, files: e.target.checked }))}
                      />
                      <div className="qc-row-main">
                        <div className="qc-row-head">
                          <label htmlFor="chk-files" className="qc-row-title" style={{ cursor: 'pointer' }}>
                            <span className="qc-icon-well" aria-hidden="true">
                              <Paperclip size={13} strokeWidth={1.8} />
                            </span>
                            Ortam &amp; Ek Dosyalar
                          </label>
                          <button
                            type="button"
                            className="qc-link-btn"
                            onClick={() => fileInputRef.current?.click()}
                          >
                            + Dosya Ekle
                          </button>
                        </div>
                        <div className="qc-row-meta qc-meta-pair">
                          <span>
                            {[bundle.environment.browser, bundle.environment.os, bundle.environment.device]
                              .filter(Boolean)
                              .join(', ') || bundle.channel}
                          </span>
                          {otherFiles.length > 0 && <span>{otherFiles.length} ek dosya</span>}
                        </div>
                        {otherFiles.length > 0 && (
                          <div className="qc-detail-panel">
                            {otherFiles.map((f) => (
                              <div className="qc-detail-line" key={f.id}>
                                <span className="qc-mono">{f.name}</span>
                                <button
                                  type="button"
                                  className="qc-link-btn"
                                  onClick={() =>
                                    setBundle((prev) =>
                                      prev ? { ...prev, files: prev.files.filter((x) => x.id !== f.id) } : prev,
                                    )
                                  }
                                >
                                  Çıkar
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* cURL / Logcat metin yapıştırma kısayolu */}
                  <div>
                    <button
                      type="button"
                      className="qc-btn qc-btn-sm"
                      onClick={() => setShowPasteBox((v) => !v)}
                    >
                      <FilePlus size={14} /> {showPasteBox ? 'Yapıştırma alanını kapat' : 'cURL veya Log metni yapıştır'}
                    </button>

                    {showPasteBox && (
                      <div className="qc-card qc-card-pad qc-stack" style={{ marginTop: 10, gap: 10 }}>
                        <label className="qc-label" htmlFor="paste-evidence">
                          cURL, HAR JSON veya Logcat metni
                        </label>
                        <textarea
                          id="paste-evidence"
                          className="qc-textarea qc-mono"
                          placeholder="curl -X POST 'https://...' veya Logcat satırlarını yapıştır"
                          value={pasteInput}
                          onChange={(e) => setPasteInput(e.target.value)}
                        />
                        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                          <button
                            type="button"
                            className="qc-btn qc-btn-sm qc-btn-primary"
                            onClick={() => {
                              ingestTextContent(pasteInput, 'yapıştırılan-kanıt.txt', pasteInput.length);
                              setPasteInput('');
                              setShowPasteBox(false);
                            }}
                          >
                            Kanıta Ekle
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Opsiyonel kısa not */}
                  <div className="qc-card qc-card-pad">
                    <label className="qc-label" htmlFor="user-note">
                      Kısa notun (isteğe bağlı)
                    </label>
                    <textarea
                      id="user-note"
                      className="qc-textarea"
                      placeholder="Tek cümleyle ne gözlemlediğini yazabilirsin."
                      value={bundle.userNote ?? ''}
                      onChange={(e) => setBundle((prev) => (prev ? { ...prev, userNote: e.target.value } : prev))}
                    />
                  </div>
                </>
              )}

              {/* -------------------- ADIM 2: KONTROL ET (GİZLİLİK) -------------------- */}
              {step === 2 && redactionResult && (
                <>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <h1 className="qc-page-title">Temizlenen hassas verileri kontrol et</h1>
                      <HelpTip
                        label="Yerel gizlilik kontrolü hakkında"
                        text="Tüm maskeleme tarayıcında tamamlanır; paylaşılan raporda yalnızca güvenli etiketler yer alır."
                        align="end"
                      />
                    </div>
                    <p className="qc-page-sub">Hiçbir veri dışarı gönderilmedi; maskeleme tarayıcında tamamlandı.</p>
                  </div>

                  <div className="qc-safe-summary">
                    <ShieldCheck size={16} aria-hidden="true" />
                    <span>
                      {totalRedactions > 0
                        ? `${totalRedactions} hassas veri yerelde güvenli etiketlere çevrildi.`
                        : 'Metin ve loglarda hassas veri tespit edilmedi.'}
                    </span>
                  </div>

                  {screenshotFiles.some((f) => Boolean(f.dataUrl)) && selected.screenshot && (() => {
                    const shotsWithData = screenshotFiles.filter((f) => Boolean(f.dataUrl));
                    const unblurredCount = shotsWithData.filter((f) => (f.blurredAreasCount ?? 0) === 0).length;
                    if (shotsWithData.length === 1) {
                      const single = shotsWithData[0]!;
                      return (
                        <div className="qc-card qc-card-pad qc-handoff-row">
                          <div>
                            <div className="qc-row-title">Görsel gizliliği</div>
                            <div className="qc-row-meta">
                              {single.blurredAreasCount
                                ? `Görselde ${single.blurredAreasCount} alan kalıcı olarak gizlendi.`
                                : 'Görselde gizlenen alan yok.'}
                            </div>
                          </div>
                          <button
                            type="button"
                            className="qc-btn qc-btn-sm"
                            onClick={() => setBlurTargetId(single.id)}
                          >
                            <EyeOff size={13} aria-hidden="true" />{' '}
                            {single.blurredAreasCount ? 'Alanı düzenle' : 'Alan gizle'}
                          </button>
                        </div>
                      );
                    }
                    return (
                      <div className="qc-card qc-card-pad qc-stack" style={{ gap: 10 }}>
                        <div>
                          <div className="qc-row-title">
                            Görsel gizliliği ({shotsWithData.length} görsel)
                          </div>
                          <div className="qc-row-meta">
                            {unblurredCount === 0
                              ? `Tüm görsellerde toplam ${totalBlurredAreas} alan kalıcı olarak gizlendi.`
                              : totalBlurredAreas > 0
                                ? `${shotsWithData.length - unblurredCount}/${shotsWithData.length} görselde alan gizlendi; ${unblurredCount} görselde gizlenen alan yok.`
                                : `${shotsWithData.length} görselin hiçbirinde gizlenen alan yok.`}
                          </div>
                        </div>
                        <div className="qc-img-audit-list">
                          {shotsWithData.map((shot, idx) => (
                            <div className="qc-img-audit-row" key={shot.id}>
                              <div style={{ minWidth: 0, flex: 1 }}>
                                <div className="qc-mono qc-thumb-name" title={shot.name}>
                                  {idx + 1}. {shot.name}
                                </div>
                                <div className="qc-row-meta" style={{ marginTop: 0 }}>
                                  {shot.blurredAreasCount
                                    ? `${shot.blurredAreasCount} alan gizlendi`
                                    : 'Gizlenen alan yok'}
                                </div>
                              </div>
                              <button
                                type="button"
                                className="qc-btn qc-btn-sm"
                                aria-label={
                                  shot.blurredAreasCount
                                    ? `Görsel ${idx + 1}: gizlenen alanları düzenle`
                                    : `Görsel ${idx + 1}: alan gizle`
                                }
                                onClick={() => setBlurTargetId(shot.id)}
                              >
                                <EyeOff size={13} aria-hidden="true" />{' '}
                                {shot.blurredAreasCount ? 'Alanı düzenle' : 'Alan gizle'}
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })()}

                  {(() => {
                    const categoryEntries = Object.entries(redactionResult.report.byCategory).filter(
                      ([, count]) => count > 0,
                    );
                    const activeFilter =
                      redactionCategoryFilter &&
                      categoryEntries.some(([cat]) => cat === redactionCategoryFilter)
                        ? redactionCategoryFilter
                        : null;
                    const visibleFindings = activeFilter
                      ? redactionResult.report.findings.filter((f) => f.category === activeFilter)
                      : redactionResult.report.findings;

                    return (
                      <>
                        {categoryEntries.length > 0 && (
                          <div
                            className="qc-filter-bar"
                            role="group"
                            aria-label="Maskeleme kategori özeti"
                          >
                            <button
                              type="button"
                              className="qc-filter-chip"
                              aria-pressed={activeFilter === null}
                              onClick={() => setRedactionCategoryFilter(null)}
                            >
                              Tümü ({redactionResult.report.findings.length})
                            </button>
                            {categoryEntries.map(([category, count]) => (
                              <button
                                key={category}
                                type="button"
                                className="qc-filter-chip"
                                aria-pressed={activeFilter === category}
                                onClick={() =>
                                  setRedactionCategoryFilter(activeFilter === category ? null : category)
                                }
                              >
                                {formatRedactionCategory(category)} ({count})
                              </button>
                            ))}
                          </div>
                        )}

                        <div className="qc-card">
                          {visibleFindings.length === 0 ? (
                            <StateView
                              variant="empty"
                              title="Maskelenecek hassas metin bulunmadı"
                              description="Seçili kanıtlarda hassas veri tespit edilmedi; bir sonraki adıma geçebilirsin."
                            />
                          ) : (
                            visibleFindings.map((f) => (
                              <div className="qc-list-row" key={f.id}>
                                <div className="qc-row-main">
                                  <div className="qc-row-title">{f.ruleName}</div>
                                  <div
                                    style={{
                                      display: 'flex',
                                      flexWrap: 'wrap',
                                      alignItems: 'center',
                                      gap: '4px 10px',
                                      marginTop: 5,
                                    }}
                                  >
                                    <span className="qc-pill is-safe qc-mono">{f.placeholder}</span>
                                    <span className="qc-row-meta" style={{ marginTop: 0 }}>
                                      Önizleme: <span className="qc-mono">{f.previewMasked}</span>
                                    </span>
                                  </div>
                                  <div className="qc-row-meta" style={{ marginTop: 4 }}>
                                    {f.location}
                                  </div>
                                </div>
                              </div>
                            ))
                          )}
                        </div>
                      </>
                    );
                  })()}
                </>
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
                      <div style={{ paddingTop: 10, borderTop: '1px solid var(--border-subtle)', display: 'flex', flexDirection: 'column', gap: 10 }}>
                        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                          <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-secondary)' }}>
                            ChatGPT / Claude / Copilot sohbetinde iyileştir
                          </span>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                            <button type="button" className="qc-btn qc-btn-sm" onClick={handleCopyByoPrompt}>
                              {copiedByo ? <Check size={13} /> : <Copy size={13} />}{' '}
                              {copiedByo ? 'Kopyalandı' : 'İstem Kopyala'}
                            </button>
                            <button
                              type="button"
                              className="qc-btn qc-btn-sm qc-btn-ghost"
                              onClick={() => setShowByoImport((v) => !v)}
                            >
                              {showByoImport ? 'Kapat' : 'JSON Yanıt Yapıştır'}
                            </button>
                          </div>
                        </div>
                        {showByoImport && (
                          <div className="qc-stack" style={{ gap: 8 }}>
                            <textarea
                              className="qc-textarea qc-mono"
                              aria-label="AI JSON yanıtı"
                              placeholder='Sohbetten dönen JSON çıktısını buraya yapıştır...'
                              value={byoJsonInput}
                              onChange={(e) => setByoJsonInput(e.target.value)}
                            />
                            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                              <button
                                type="button"
                                className="qc-btn qc-btn-sm qc-btn-primary"
                                onClick={handleApplyByoResponse}
                              >
                                Taslağa Uygula
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                      {bridge.llm &&
                        prefs.llmProvider !== 'mock' &&
                        prefs.llmProvider !== 'byo-chat' && (
                          <div
                            style={{
                              paddingTop: 10,
                              borderTop: '1px solid var(--border-subtle)',
                              display: 'flex',
                              flexDirection: 'column',
                              gap: 10,
                            }}
                          >
                            <div
                              style={{
                                display: 'flex',
                                flexWrap: 'wrap',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: 8,
                              }}
                            >
                              <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-secondary)' }}>
                                {PROVIDER_PRESETS[prefs.llmProvider].label}
                              </span>
                              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                                {llmNeedsKey ? (
                                  <button
                                    type="button"
                                    className="qc-link-btn"
                                    onClick={() => setShowSettings(true)}
                                  >
                                    Ayarlar&apos;dan API anahtarı gir
                                  </button>
                                ) : generatingAi ? (
                                  <button
                                    type="button"
                                    className="qc-btn qc-btn-sm qc-btn-ghost"
                                    onClick={() => aiAbortRef.current?.abort()}
                                  >
                                    <X size={13} aria-hidden="true" /> İptal
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    className="qc-btn qc-btn-sm"
                                    onClick={() => void handleGenerateAiDraft()}
                                  >
                                    <Sparkles size={13} aria-hidden="true" /> AI ile Geliştir
                                  </button>
                                )}
                                {externalDraft && !generatingAi && (
                                  <button
                                    type="button"
                                    className="qc-link-btn"
                                    onClick={() => {
                                      setExternalDraft(null);
                                      setAiNotice(null);
                                      notify('Yerel taslağa dönüldü');
                                    }}
                                  >
                                    Yerel taslağa dön
                                  </button>
                                )}
                              </div>
                            </div>
                            {aiCanSendScreenshot && (
                              <div className="qc-stack" style={{ gap: 6 }}>
                                <label className="qc-check-chip" htmlFor="ai-send-shot">
                                  <input
                                    id="ai-send-shot"
                                    type="checkbox"
                                    className="qc-checkbox"
                                    style={{ marginTop: 0 }}
                                    checked={sendScreenshotToAi}
                                    onChange={(e) => setSendScreenshotToAi(e.target.checked)}
                                  />
                                  <span>
                                    {sanitizedImageFiles.length > 1
                                      ? `Ekran görüntülerini de gönder (${Math.min(sanitizedImageFiles.length, 3)})`
                                      : 'Ekran görüntüsünü de gönder'}
                                  </span>
                                </label>
                                {sendScreenshotToAi && sanitizedImageFiles.length > 3 && (
                                  <div className="qc-row-meta" style={{ marginTop: 0 }}>
                                    AI isteğine ilk 3 ekran görüntüsü eklenir.
                                  </div>
                                )}
                                {sendScreenshotToAi && hasUnblurredAiImage && (
                                  <div className="qc-mask-warn" role="status" style={{ marginTop: 0 }}>
                                    <span>
                                      {sanitizedImageFiles.length > 1
                                        ? `${unblurredAiImages.length} görselde gizlenen alan yok; okunur veriler gönderilebilir.`
                                        : 'Görselde gizlenen alan yok; okunur veriler gönderilebilir.'}
                                    </span>{' '}
                                    {unblurredAiImages[0] && (
                                      <button
                                        type="button"
                                        className="qc-link-btn"
                                        aria-label="Gönderilecek görselde alan gizle"
                                        onClick={() => setBlurTargetId(unblurredAiImages[0]!.id)}
                                      >
                                        Alan gizle
                                      </button>
                                    )}
                                  </div>
                                )}
                              </div>
                            )}
                            {generatingAi && (
                              <StateView
                                variant="loading"
                                title="AI bulgu taslağını iyileştiriyor"
                                description={
                                  aiSendsScreenshot
                                    ? 'Maskelenmiş kanıtlar ve ekran görüntüsü gönderiliyor.'
                                    : 'Yalnızca yerelde maskelenmiş kanıtlar işleniyor.'
                                }
                              />
                            )}
                            {aiNotice && !generatingAi && (
                              <div className="qc-row-meta" role="status" style={{ marginTop: 0 }}>
                                {aiNotice}
                              </div>
                            )}
                          </div>
                        )}

                      {draftView === 'preview' ? (
                    <div className="qc-stack" style={{ gap: 14 }}>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                        <span className="qc-pill">{FINDING_CATEGORY_LABELS[draft.findingCategory]}</span>
                        <span className="qc-pill is-safe">{draft.redactionsApplied} veri maskelendi</span>
                      </div>
                      <p className="qc-report-env">{draft.environmentSummary}</p>

                      <div>
                        <h2 className="qc-h3">Yeniden Üretme Adımları</h2>
                        <ol className="qc-steps-ol">
                          {draft.stepsToReproduce.map((s, idx) => (
                            <li key={idx}>{s}</li>
                          ))}
                        </ol>
                      </div>

                      <div className="qc-two-col">
                        <div className="qc-subbox">
                          <h2 className="qc-h3 qc-h3-icon">
                            <CheckCircle2 size={14} strokeWidth={1.8} aria-hidden="true" />
                            Beklenen
                          </h2>
                          <div>{draft.expectedResult}</div>
                        </div>
                        <div className="qc-subbox">
                          <h2 className="qc-h3 qc-h3-icon">
                            <AlertCircle size={14} strokeWidth={1.8} aria-hidden="true" />
                            Gerçekleşen
                          </h2>
                          <div>{draft.actualResult}</div>
                        </div>
                      </div>

                      <div>
                        <h2 className="qc-h3">Ön Değerlendirme</h2>
                        <div style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-secondary)' }}>{draft.triageReasoning}</div>
                      </div>

                      {draft.missingInformation.length > 0 && (
                        <div className="qc-subbox">
                          <h2 className="qc-h3">Doğrulanması Önerilen Noktalar</h2>
                          <ul style={{ margin: 0, paddingLeft: 16, fontSize: 'var(--fs-sm)', color: 'var(--text-secondary)' }}>
                            {draft.missingInformation.map((m, i) => (
                              <li key={i}>{m}</li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {draft.technicalEvidenceJson && (
                        <div className="qc-tech-evidence">
                          <div className="qc-tech-evidence-head">
                            <button
                              type="button"
                              className="qc-link-btn"
                              aria-expanded={showTechJson}
                              onClick={() => setShowTechJson((v) => !v)}
                            >
                              {showTechJson
                                ? 'Teknik kanıt özetini gizle'
                                : 'Teknik kanıt özeti (JSON)'}
                            </button>
                            {showTechJson && (
                              <button
                                type="button"
                                className="qc-btn qc-btn-sm"
                                onClick={() =>
                                  void handleCopySnippet(
                                    draft.technicalEvidenceJson!,
                                    'Teknik kanıt JSON kopyalandı',
                                  )
                                }
                              >
                                <Copy size={13} aria-hidden="true" /> Kopyala
                              </button>
                            )}
                          </div>
                          {showTechJson && (
                            <pre className="qc-code qc-code-compact" tabIndex={0}>
                              {draft.technicalEvidenceJson}
                            </pre>
                          )}
                        </div>
                      )}
                    </div>
                  ) : (
                    <pre className="qc-code" tabIndex={0}>
                      {draftView === 'plain'
                        ? formatPlainText(draft)
                        : draftView === 'json'
                          ? formatFindingJson(draft)
                          : formatStandardMarkdown(draft)}
                    </pre>
                  )}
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
            <aside className="qc-aside" aria-label="Paket Özeti">
              <div className="qc-card qc-card-pad">
                <h2 className="qc-section-kicker">Paket Özeti</h2>
                <div className="qc-kv-row">
                  <span style={{ color: 'var(--text-secondary)' }}>Kanal</span>
                  <span style={{ fontWeight: 600 }}>{CHANNEL_LABEL_TR[bundle.channel]}</span>
                </div>
                <div className="qc-kv-row">
                  <span style={{ color: 'var(--text-secondary)' }}>Seçili kanıt</span>
                  <span className="qc-tabular" style={{ fontWeight: 600 }}>
                    {selectedCount}/4 kategori
                  </span>
                </div>
                <div className="qc-kv-row">
                  <span style={{ color: 'var(--text-secondary)' }}>Yakalanan kayıt</span>
                  <span className="qc-tabular" style={{ fontWeight: 600 }}>
                    {activeErrorCount} hata, {bundle.steps.length} adım
                  </span>
                </div>
                <div className="qc-kv-row">
                  <span style={{ color: 'var(--text-secondary)' }}>Maskelenen veri</span>
                  <span className="qc-tabular" style={{ fontWeight: 600, color: 'var(--status-safe)' }}>
                    {totalRedactions} öğe
                  </span>
                </div>
                <div className="qc-kv-row">
                  <span style={{ color: 'var(--text-secondary)' }}>Görsel gizleme</span>
                  <span className="qc-tabular" style={{ fontWeight: 600 }}>
                    {screenshotFiles.length > 1
                      ? `${screenshotFiles.length} görsel, ${totalBlurredAreas} alan`
                      : `${totalBlurredAreas} alan`}
                  </span>
                </div>
                <div className="qc-kv-row">
                  <span style={{ color: 'var(--text-secondary)' }}>Bulgu türü</span>
                  <span style={{ fontWeight: 600 }}>
                    {draft ? FINDING_CATEGORY_LABELS[draft.findingCategory] : 'Genel'}
                  </span>
                </div>
                <div className="qc-aside-sub">
                  <span className="qc-row-meta" style={{ marginTop: 0 }}>
                    {step === 1
                      ? 'Sıradaki: Gizlilik kontrolü'
                      : step === 2
                        ? 'Sıradaki: Bulgu kaydını oluştur'
                        : 'Kopyalamaya veya .zip indirmeye hazır'}
                  </span>
                </div>
              </div>
            </aside>
          </div>
        )}
      </main>

      {/* 4. YAPIŞKAN ALT ÇUBUK — Her adımda en fazla 1 birincil + 1 ikincil aksiyon */}
      {bundle && !showSettings && !showJiraExportView && (
        <footer className="qc-footer">
          <div className="qc-footer-inner">
            {step === 1 && (
              <>
                <div className="qc-footer-left">
                  <span>{selectedCount} kategori seçili</span>
                </div>
                <div className="qc-footer-right">
                  <button type="button" className="qc-btn qc-btn-primary" onClick={() => setStep(2)}>
                    Kontrol Et <ArrowRight size={14} />
                  </button>
                </div>
              </>
            )}

            {step === 2 && (
              <>
                <button
                  type="button"
                  className="qc-btn qc-btn-ghost qc-btn-collapse-sm"
                  aria-label="Geri"
                  onClick={() => setStep(1)}
                >
                  <ArrowLeft size={14} aria-hidden="true" /> <span className="qc-btn-label">Geri</span>
                </button>
                <div className="qc-footer-right">
                  <button type="button" className="qc-btn qc-btn-primary" onClick={() => setStep(3)}>
                    Bulgu Kaydını Hazırla <ArrowRight size={14} />
                  </button>
                </div>
              </>
            )}

            {step === 3 && (
              <>
                <button
                  type="button"
                  className="qc-btn qc-btn-ghost qc-btn-collapse-sm"
                  aria-label="Geri"
                  onClick={() => setStep(2)}
                >
                  <ArrowLeft size={14} aria-hidden="true" /> <span className="qc-btn-label">Geri</span>
                </button>
                <div className="qc-footer-right">
                  <button type="button" className="qc-btn" onClick={handleDownloadZip}>
                    <Download size={14} /> .zip İndir
                  </button>
                  <button type="button" className="qc-btn qc-btn-primary" onClick={handleCopyDraft}>
                    {copiedDraft ? <Check size={14} /> : <Copy size={14} />}{' '}
                    {copiedDraft
                      ? 'Kopyalandı'
                      : draftView === 'plain'
                        ? 'Metin Kopyala'
                        : draftView === 'json'
                          ? 'JSON Kopyala'
                          : 'Raporu Kopyala'}
                  </button>
                </div>
              </>
            )}
          </div>
        </footer>
      )}

      {/* ODAKLI GÖRSEL BLUR MODALI */}
      {blurTargetId && blurTargetFile?.dataUrl && (
        <BlurModal
          imageDataUrl={blurTargetFile.dataUrl}
          onClose={() => setBlurTargetId(null)}
          onSave={(redactedUrl, count, summary) => {
            const comma = redactedUrl.indexOf(',');
            const approxBytes = comma >= 0 ? Math.round(((redactedUrl.length - comma - 1) * 3) / 4) : undefined;
            const highlighted = summary?.highlightedAreasCount ?? 0;
            setBundle((prev) =>
              prev
                ? {
                    ...prev,
                    files: prev.files.map((f) =>
                      f.id === blurTargetId
                        ? {
                            ...f,
                            dataUrl: redactedUrl,
                            mimeType: 'image/png',
                            ...(approxBytes ? { sizeBytes: approxBytes } : {}),
                            blurredAreasCount: (f.blurredAreasCount ?? 0) + count,
                          }
                        : f,
                    ),
                  }
                : prev,
            );
            setBlurTargetId(null);
            if (count > 0 && highlighted > 0) {
              notify(`${count} alan gizlendi, ${highlighted} alan vurgulandı`);
            } else if (count > 0) {
              notify(`${count} görsel alanı kalıcı olarak gizlendi`);
            } else if (highlighted > 0) {
              notify(`${highlighted} hata bölgesi vurgulandı`);
            } else {
              notify('Görsel güncellendi');
            }
          }}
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
