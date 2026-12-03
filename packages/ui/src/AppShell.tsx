import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  Check,
  Circle,
  Copy,
  Download,
  EyeOff,
  FilePlus,
  Lock,
  Settings,
  ShieldCheck,
  Square,
  Upload,
} from 'lucide-react';
import {
  parseCurl,
  parseHar,
  parseLogcat,
  type EvidenceBundle,
  type TeamConfig,
} from '@qa-copilot/core';
import { redactEvidenceBundle } from '@qa-copilot/redaction';
import {
  buildDraftFromBundle,
  createEvidenceZip,
  formatJiraCloudMarkdown,
  formatJiraWikiMarkup,
  type BugDraft,
  type DraftTone,
} from '@qa-copilot/jira-kit';
import { buildCopyableByoChatPrompt, parseByoChatResponse } from '@qa-copilot/llm-adapters';
import type { HostBridge, LiveSessionSnapshot, UiPreferences } from './host-bridge.js';
import { createSampleEvidenceBundle, generateSampleScreenshotDataUrl } from './sample-data.js';
import { BlurModal } from './components/BlurModal.js';
import { SettingsView } from './components/SettingsView.js';

export interface AppShellProps {
  bridge: HostBridge;
  initialBundle?: EvidenceBundle | null;
}

type FlowStep = 1 | 2 | 3;
type DraftViewMode = 'preview' | 'wiki' | 'markdown';

export function AppShell({ bridge, initialBundle = null }: AppShellProps) {
  const [prefs, setPrefs] = useState<UiPreferences>(() => bridge.loadPreferences());
  const [showSettings, setShowSettings] = useState(false);
  const [bundle, setBundle] = useState<EvidenceBundle | null>(initialBundle);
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

  // Görsel blur modalı
  const [blurTargetId, setBlurTargetId] = useState<string | null>(null);

  // Adım 3 düzenleme
  const [tone, setTone] = useState<DraftTone>('standard');
  const [draftView, setDraftView] = useState<DraftViewMode>('preview');
  const [customTitle, setCustomTitle] = useState<string | null>(null);
  const [externalDraft, setExternalDraft] = useState<BugDraft | null>(null);
  const [showByoImport, setShowByoImport] = useState(false);
  const [byoJsonInput, setByoJsonInput] = useState('');

  // Canlı eklenti kayıt oturumu (yalnızca extension modunda aktiftir)
  const [liveSession, setLiveSession] = useState<LiveSessionSnapshot>({
    recording: false,
    stepsCount: 0,
    errorsCount: 0,
    noiseFilteredCount: 0,
  });
  const [capturingLive, setCapturingLive] = useState(false);

  // Toast bildirimi
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', prefs.theme);
    bridge.savePreferences(prefs);
  }, [prefs, bridge]);

  useEffect(() => {
    if (bridge.mode !== 'extension') return;
    bridge.getSessionState?.().then((snap) => setLiveSession(snap)).catch(() => {});
    const unsubSession = bridge.subscribeSessionUpdates?.((snap) => setLiveSession(snap));
    const unsubBug = bridge.subscribeBugCaptured?.((captured) => {
      setBundle(captured);
      setCustomTitle(null);
      setStep(1);
      setShowSettings(false);
      notify('Anlık ekran görüntüsü ve loglar yakalandı');
    });
    return () => {
      unsubSession?.();
      unsubBug?.();
    };
  }, [bridge]);

  async function handleStartLiveSession() {
    if (!bridge.startSession) return;
    const snap = await bridge.startSession();
    setLiveSession(snap);
    notify('Canlı kayıt başladı — normal testine devam edebilirsin');
  }

  async function handleStopLiveSession() {
    if (!bridge.stopSession) return;
    const snap = await bridge.stopSession();
    setLiveSession(snap);
    notify('Canlı kayıt durduruldu');
  }

  async function handleCaptureLiveBug() {
    if (!bridge.captureBugNow) return;
    setCapturingLive(true);
    try {
      const captured = await bridge.captureBugNow();
      if (captured) {
        setBundle(captured);
        setCustomTitle(null);
        setStep(1);
        notify('Ekran görüntüsü, adımlar ve hatalar yakalandı');
      }
    } finally {
      setCapturingLive(false);
    }
  }

  function notify(message: string) {
    setToast(message);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2600);
  }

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

  // Canlı yerel PII maskeleme (her değişiklikte sıfır ağ çağrısıyla güncellenir)
  const redactionResult = useMemo(() => {
    if (!filteredBundle) return null;
    return redactEvidenceBundle(filteredBundle, {
      enableBuiltinTckn: prefs.enableTckn,
      enableBuiltinIban: prefs.enableIban,
      enableBuiltinCreditCard: prefs.enableCreditCard,
      enableBuiltinJwt: prefs.enableJwt,
    });
  }, [filteredBundle, prefs.enableTckn, prefs.enableIban, prefs.enableCreditCard, prefs.enableJwt]);

  // Deterministik veya BYO-Chat'ten doğrulanmış Jira taslağı
  const draft = useMemo(() => {
    if (externalDraft) {
      return customTitle !== null ? { ...externalDraft, title: customTitle } : externalDraft;
    }
    if (!redactionResult) return null;
    const built = buildDraftFromBundle(redactionResult.sanitized, redactionResult.report, tone);
    return customTitle !== null ? { ...built, title: customTitle } : built;
  }, [externalDraft, redactionResult, tone, customTitle]);

  const screenshotFile = useMemo(
    () => bundle?.files.find((f) => f.kind === 'screenshot') ?? null,
    [bundle],
  );
  const otherFiles = useMemo(
    () => bundle?.files.filter((f) => f.kind !== 'screenshot') ?? [],
    [bundle],
  );

  function ensureBundle(channel: 'web' | 'mobile' | 'api' = 'api'): EvidenceBundle {
    if (bundle) return bundle;
    const created: EvidenceBundle = {
      id: `bundle-${Date.now()}`,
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
    return created;
  }

  function startWithSample() {
    const sampleImg = generateSampleScreenshotDataUrl();
    setBundle(createSampleEvidenceBundle(sampleImg));
    setCustomTitle(null);
    setStep(1);
    setExpanded(null);
    notify('Örnek vaka yüklendi');
  }

  function handleIngestFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;

    Array.from(fileList).forEach((file) => {
      if (file.type.startsWith('image/')) {
        const reader = new FileReader();
        reader.onload = () => {
          const dataUrl = String(reader.result);
          setBundle((prev) => {
            const base = prev ?? ensureBundle('mobile');
            return {
              ...base,
              files: [
                ...base.files.filter((f) => f.kind !== 'screenshot'),
                {
                  id: `shot-${Date.now()}`,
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
          setStep(1);
          notify(`${file.name} eklendi`);
        };
        reader.readAsDataURL(file);
        return;
      }

      const reader = new FileReader();
      reader.onload = () => {
        const text = String(reader.result);
        ingestTextContent(text, file.name, file.size);
      };
      reader.readAsText(file);
    });
  }

  function ingestTextContent(text: string, filename: string, sizeBytes: number) {
    const trimmed = text.trim();
    if (!trimmed) return;

    setBundle((prev) => {
      const base = prev ?? ensureBundle('api');
      const next: EvidenceBundle = {
        ...base,
        networkErrors: [...base.networkErrors],
        consoleErrors: [...base.consoleErrors],
        files: [...base.files],
      };

      if (/^curl\s/i.test(trimmed)) {
        try {
          const parsed = parseCurl(trimmed);
          next.networkErrors.push({
            id: `curl-${Date.now()}`,
            timestamp: new Date().toTimeString().slice(0, 8),
            method: parsed.method,
            url: parsed.url,
            status: 500,
            requestHeaders: parsed.headers,
            ...(parsed.body ? { requestBody: parsed.body } : {}),
          });
          next.files.push({
            id: `file-${Date.now()}`,
            name: filename || 'request.curl',
            mimeType: 'text/plain',
            sizeBytes,
            kind: 'curl',
            contentText: trimmed,
          });
          notify('cURL isteği ayrıştırıldı');
          return next;
        } catch {
          // Düz dosya olarak ekle
        }
      }

      if (filename.toLowerCase().endsWith('.har') || trimmed.includes('"entries"')) {
        try {
          const { errors, filteredCount } = parseHar(trimmed);
          next.networkErrors.push(...errors);
          next.noiseFilteredCount += filteredCount;
          next.files.push({
            id: `file-${Date.now()}`,
            name: filename || 'trace.har',
            mimeType: 'application/json',
            sizeBytes,
            kind: 'har',
            contentText: trimmed,
          });
          notify(`HAR ayrıştırıldı (${errors.length} hata, ${filteredCount} normal istek elendi)`);
          return next;
        } catch {
          // Düz dosya olarak ekle
        }
      }

      const { errors: logErrors, filteredLines } = parseLogcat(trimmed);
      if (logErrors.length > 0) {
        next.consoleErrors.push(...logErrors);
        next.noiseFilteredCount += filteredLines;
        next.files.push({
          id: `file-${Date.now()}`,
          name: filename || 'device-log.txt',
          mimeType: 'text/plain',
          sizeBytes,
          kind: 'logcat',
          contentText: trimmed,
        });
        notify(`Log ayrıştırıldı (${logErrors.length} hata satırı)`);
        return next;
      }

      next.files.push({
        id: `file-${Date.now()}`,
        name: filename || 'pasted-evidence.txt',
        mimeType: 'text/plain',
        sizeBytes,
        kind: 'text',
        contentText: trimmed,
      });
      notify(`${filename || 'Metin kanıtı'} eklendi`);
      return next;
    });
    setStep(1);
  }

  // Global ⌘V / Ctrl+V ile ekran görüntüsü yapıştırma
  useEffect(() => {
    function onPaste(e: ClipboardEvent) {
      if (showSettings) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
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
  }, [showSettings, bundle]);

  async function handleCopyDraft() {
    if (!draft) return;
    const format =
      draftView === 'markdown' || (draftView === 'preview' && prefs.outputFormat === 'markdown')
        ? 'markdown'
        : 'wiki-markup';
    const text = format === 'markdown' ? formatJiraCloudMarkdown(draft) : formatJiraWikiMarkup(draft);
    await bridge.copyText(text);
    notify(format === 'markdown' ? 'Jira Cloud Markdown kopyalandı' : 'Jira Data Center Wiki kopyalandı');
  }

  function handleDownloadZip() {
    if (!redactionResult || !draft) return;
    const zipBytes = createEvidenceZip(redactionResult.sanitized, draft, redactionResult.report);
    bridge.downloadBinary(`qa-evidence-${Date.now()}.zip`, zipBytes, 'application/zip');
    notify('Maskelenmiş kanıt paketi (.zip) indirildi');
  }

  function handleDownloadSampleConfig() {
    const sample: TeamConfig = {
      version: '1.0.0',
      teamName: 'QA Ekibi',
      jira: {
        target: prefs.outputFormat === 'markdown' ? 'cloud' : 'data-center',
        baseUrl: 'https://jira.kurum.internal',
        defaultProjectKey: 'QA',
        defaultIssueType: 'Bug',
        outputFormat: prefs.outputFormat,
      },
      llm: {
        provider: prefs.llmProvider,
        mode: 'serverless',
        maxImageWidthPx: 1600,
        maxLogChars: 12000,
      },
      capture: {
        ringBufferSteps: 50,
        ringBufferErrors: 30,
        ignoredDomains: ['google-analytics.com'],
        ignoredExtensions: ['.png', '.css', '.woff2'],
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
    setPrefs((prev) => ({
      ...prev,
      outputFormat: cfg.jira.outputFormat,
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
    const { fullPrompt, redactionsCount } = buildCopyableByoChatPrompt(filteredBundle, {
      tone,
      redactionOptions: {
        enableBuiltinTckn: prefs.enableTckn,
        enableBuiltinIban: prefs.enableIban,
        enableBuiltinCreditCard: prefs.enableCreditCard,
        enableBuiltinJwt: prefs.enableJwt,
      },
    });
    await bridge.copyText(fullPrompt);
    notify(`Maskelenmiş prompt kopyalandı (${redactionsCount} hassas veri temiz)`);
  }

  function handleApplyByoResponse() {
    try {
      const parsed = parseByoChatResponse(byoJsonInput);
      setExternalDraft(parsed);
      setCustomTitle(null);
      setByoJsonInput('');
      setShowByoImport(false);
      notify('Kendi AI sohbetinden gelen taslak Zod ile doğrulandı');
    } catch {
      notify('Geçerli BugDraft JSON formatı bulunamadı');
    }
  }

  const selectedCount = [
    selected.screenshot && Boolean(screenshotFile),
    selected.errors && Boolean(bundle && (bundle.networkErrors.length > 0 || bundle.consoleErrors.length > 0)),
    selected.steps && Boolean(bundle && bundle.steps.length > 0),
    selected.files && Boolean(bundle),
  ].filter(Boolean).length;

  const activeErrorCount = (bundle?.networkErrors.length ?? 0) + (bundle?.consoleErrors.length ?? 0);
  const totalRedactions = redactionResult?.report.totalRedactions ?? 0;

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

      {/* 1. YALIN ÜST ÇUBUK (Teknik yapılandırma rozetleri yok) */}
      <header className="qc-header">
        <div className="qc-brand">
          <span className="qc-brand-mark" aria-hidden="true">
            <ShieldCheck size={14} />
          </span>
          <span>QA Co-Pilot</span>
        </div>

        <div className="qc-header-actions">
          {bundle && !showSettings && (
            <button
              type="button"
              className="qc-btn qc-btn-sm qc-btn-ghost"
              onClick={() => {
                setBundle(null);
                setCustomTitle(null);
                setStep(1);
              }}
            >
              Yeni Kayıt
            </button>
          )}
          <button
            type="button"
            className="qc-btn qc-btn-sm qc-btn-ghost"
            aria-label="Ayarlar"
            aria-pressed={showSettings}
            onClick={() => setShowSettings((prev) => !prev)}
          >
            <Settings size={15} />
            <span>Ayarlar</span>
          </button>
        </div>
      </header>

      {/* 2. SAKİN 3 ADIMLI İLERLEME ÇUBUĞU (Yalnızca aktif kayıtta görünür) */}
      {bundle && !showSettings && (
        <nav className="qc-stepper" aria-label="Bug raporu adımları">
          <div className="qc-stepper-inner">
            {(
              [
                [1, 'Yakala'],
                [2, 'Kontrol Et'],
                [3, 'Aktar'],
              ] as const
            ).map(([num, label], idx) => (
              <div key={num} style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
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
                </button>
              </div>
            ))}
          </div>
        </nav>
      )}

      {/* 3. ANA İÇERİK */}
      <main className="qc-main">
        {showSettings ? (
          <SettingsView
            prefs={prefs}
            onChangePrefs={setPrefs}
            onBack={() => setShowSettings(false)}
            onNotify={notify}
            onDownloadConfig={handleDownloadSampleConfig}
            onImportConfig={handleImportConfig}
          />
        ) : !bundle ? (
          /* İLK AÇILIŞ — TEK ODAK, SIFIR KAFA KARIŞIKLIĞI */
          <section className="qc-onboarding" aria-labelledby="start-heading">
            <div>
              <h1 id="start-heading" className="qc-page-title">
                {bridge.mode === 'extension' && liveSession.recording
                  ? 'Canlı test kaydı sürüyor'
                  : 'Yeni bug kaydı oluştur'}
              </h1>
              <p className="qc-page-sub">
                {bridge.mode === 'extension' && liveSession.recording
                  ? 'Hata gördüğünde tek tıkla ekran görüntüsü ve logları yakala.'
                  : bridge.mode === 'extension'
                    ? 'Aktif sekmede sessiz kayıt başlat veya dosya bırak.'
                    : 'Ekran görüntüsü veya log bırak, gerisini biz hazırlayalım.'}
              </p>
            </div>

            {bridge.mode === 'extension' && (
              <div className="qc-card qc-card-pad qc-stack" style={{ gap: 12 }}>
                {liveSession.recording ? (
                  <>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontWeight: 600, fontSize: 13 }}>
                        <span className="qc-dot-danger" style={{ marginTop: 0 }} aria-hidden="true" />
                        <span>{liveSession.tabTitle || 'Aktif Sekme'}</span>
                      </span>
                      <span className="qc-pill qc-tabular">
                        {liveSession.stepsCount} adım · {liveSession.errorsCount} hata
                      </span>
                    </div>
                    {liveSession.tabUrl && (
                      <div className="qc-row-meta qc-mono">{liveSession.tabUrl}</div>
                    )}
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button
                        type="button"
                        className="qc-btn qc-btn-primary"
                        style={{ flex: 1 }}
                        disabled={capturingLive}
                        onClick={handleCaptureLiveBug}
                      >
                        <Camera size={15} /> {capturingLive ? 'Yakalanıyor...' : 'Bug Yakala (Alt+Shift+B)'}
                      </button>
                      <button
                        type="button"
                        className="qc-btn qc-btn-ghost"
                        onClick={handleStopLiveSession}
                        aria-label="Kaydı Durdur"
                      >
                        <Square size={14} /> Durdur
                      </button>
                    </div>
                  </>
                ) : (
                  <button
                    type="button"
                    className="qc-btn qc-btn-primary"
                    style={{ width: '100%' }}
                    onClick={handleStartLiveSession}
                  >
                    <Circle size={13} /> Aktif Sekmede Kaydı Başlat
                  </button>
                )}
              </div>
            )}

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
              <span className="qc-dropzone-title">Dosya seç, buraya bırak veya ⌘V ile yapıştır</span>
              <span className="qc-dropzone-hint">Ekran görüntüsü (PNG/JPG), HAR, cURL veya mobil log</span>
            </div>

            <div style={{ display: 'flex', justifyContent: 'center' }}>
              <button type="button" className="qc-btn" onClick={startWithSample}>
                Örnek vakayla dene
              </button>
            </div>

            <div className="qc-trust-line">
              <Lock size={13} aria-hidden="true" />
              <span>Hassas veriler bilgisayarından çıkmadan otomatik maskelenir.</span>
            </div>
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
                    {/* Ekran görüntüsü */}
                    <div className={`qc-list-row ${!selected.screenshot ? 'is-unchecked' : ''}`}>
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
                            Ekran Görüntüsü
                          </label>
                          {screenshotFile && (
                            <button
                              type="button"
                              className="qc-link-btn"
                              onClick={() => setBlurTargetId(screenshotFile.id)}
                            >
                              {screenshotFile.blurredAreasCount ? `Blur düzenle (${screenshotFile.blurredAreasCount})` : 'Hassas alanı gizle'}
                            </button>
                          )}
                        </div>
                        <div className="qc-row-meta">
                          {screenshotFile
                            ? `${screenshotFile.name}${screenshotFile.blurredAreasCount ? ` · ${screenshotFile.blurredAreasCount} alan gizlendi` : ''}`
                            : 'Henüz ekran görüntüsü eklenmedi.'}
                        </div>
                        {screenshotFile?.dataUrl && selected.screenshot && (
                          <div className="qc-thumb-row">
                            <img
                              src={screenshotFile.dataUrl}
                              alt="Yakalanan ekran görüntüsü"
                              className="qc-thumb"
                            />
                            <button
                              type="button"
                              className="qc-btn qc-btn-sm"
                              onClick={() => setBlurTargetId(screenshotFile.id)}
                            >
                              <EyeOff size={13} /> Blur Aç
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Hata kayıtları */}
                    <div className={`qc-list-row ${!selected.errors ? 'is-unchecked' : ''}`}>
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
                            Ağ &amp; Console Hataları
                          </label>
                          {activeErrorCount > 0 && (
                            <button
                              type="button"
                              className="qc-link-btn"
                              onClick={() => setExpanded(expanded === 'errors' ? null : 'errors')}
                            >
                              {expanded === 'errors' ? 'Gizle' : 'İncele'}
                            </button>
                          )}
                        </div>
                        <div className="qc-row-meta">
                          {activeErrorCount} hata yakalandı
                          {bundle.noiseFilteredCount > 0 ? ` · ${bundle.noiseFilteredCount} normal kayıt elendi` : ''}
                        </div>
                        {expanded === 'errors' && (
                          <div className="qc-detail-panel">
                            {bundle.networkErrors.map((ne) => (
                              <div className="qc-detail-line" key={ne.id}>
                                <span style={{ display: 'inline-flex', gap: 6 }}>
                                  <span className="qc-dot-danger" aria-hidden="true" />
                                  <span className="qc-mono">
                                    {ne.method} {ne.url} → {ne.status}
                                  </span>
                                </span>
                              </div>
                            ))}
                            {bundle.consoleErrors.map((ce) => (
                              <div className="qc-detail-line" key={ce.id}>
                                <span className="qc-mono">{ce.message}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Kullanıcı adımları */}
                    <div className={`qc-list-row ${!selected.steps ? 'is-unchecked' : ''}`}>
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
                            Kullanıcı Adımları
                          </label>
                          {bundle.steps.length > 0 && (
                            <button
                              type="button"
                              className="qc-link-btn"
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
                          <div className="qc-detail-panel">
                            {bundle.steps.map((s) => (
                              <div className="qc-detail-line" key={s.id}>
                                <span>{s.label}</span>
                                <span className="qc-mono qc-tabular">{s.timestamp}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Ortam & Ek Dosyalar */}
                    <div className={`qc-list-row ${!selected.files ? 'is-unchecked' : ''}`}>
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
                        <div className="qc-row-meta">
                          {[bundle.environment.browser, bundle.environment.os, bundle.environment.device]
                            .filter(Boolean)
                            .join(' · ') || bundle.channel}
                          {otherFiles.length > 0 ? ` · ${otherFiles.length} ek dosya` : ''}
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
                    <h1 className="qc-page-title">Temizlenen hassas verileri kontrol et</h1>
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

                  {screenshotFile && selected.screenshot && !screenshotFile.blurredAreasCount && (
                    <div className="qc-card qc-card-pad" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                      <span style={{ fontSize: 13 }}>Ekran görüntüsünde gizlemek istediğin bölge var mı?</span>
                      <button
                        type="button"
                        className="qc-btn qc-btn-sm"
                        onClick={() => setBlurTargetId(screenshotFile.id)}
                      >
                        <EyeOff size={13} /> Blur Aç
                      </button>
                    </div>
                  )}

                  <div className="qc-card">
                    {redactionResult.report.findings.length === 0 ? (
                      <div className="qc-list-row">
                        <span className="qc-row-meta">Seçili kanıtlarda maskelenecek metin bulunmadı.</span>
                      </div>
                    ) : (
                      redactionResult.report.findings.map((f) => (
                        <div className="qc-list-row" key={f.id}>
                          <div className="qc-row-main">
                            <div className="qc-row-head">
                              <span className="qc-row-title">{f.ruleName}</span>
                              <span className="qc-pill is-safe qc-mono">{f.placeholder}</span>
                            </div>
                            <div className="qc-row-meta">
                              {f.location} · Önizleme: <span className="qc-mono">{f.previewMasked}</span>
                            </div>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </>
              )}

              {/* -------------------- ADIM 3: AKTAR (TASLAK) -------------------- */}
              {step === 3 && draft && (
                <>
                  <div>
                    <h1 className="qc-page-title">Taslağı gözden geçir ve aktar</h1>
                    <p className="qc-page-sub">Başlığı düzenleyebilir, tonu seçip tek tıkla kopyalayabilirsin.</p>
                  </div>

                  <div className="qc-card qc-card-pad qc-stack" style={{ gap: 12 }}>
                    <div>
                      <label className="qc-label" htmlFor="draft-title">
                        Bug Başlığı
                      </label>
                      <input
                        id="draft-title"
                        className="qc-input"
                        value={draft.title}
                        onChange={(e) => setCustomTitle(e.target.value)}
                      />
                    </div>

                    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                      <div className="qc-seg" role="group" aria-label="Görünüm biçimi">
                        {(
                          [
                            ['preview', 'Önizleme'],
                            ['wiki', 'Jira Wiki'],
                            ['markdown', 'Markdown'],
                          ] as const
                        ).map(([k, lbl]) => (
                          <button
                            key={k}
                            type="button"
                            aria-pressed={draftView === k}
                            onClick={() => setDraftView(k)}
                          >
                            {lbl}
                          </button>
                        ))}
                      </div>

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
                          <span style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                            ChatGPT / Claude / Copilot sohbetinde iyileştir
                          </span>
                          <div style={{ display: 'flex', gap: 8 }}>
                            <button type="button" className="qc-btn qc-btn-sm" onClick={handleCopyByoPrompt}>
                              <Copy size={13} /> Prompt Kopyala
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
                  </div>

                  {draftView === 'preview' ? (
                    <div className="qc-card qc-card-pad qc-stack" style={{ gap: 14 }}>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                        <span className="qc-pill">{draft.environmentSummary}</span>
                        <span className="qc-pill is-safe">{draft.redactionsApplied} veri maskelendi</span>
                      </div>

                      <div>
                        <h2 className="qc-section-kicker">Yeniden Üretme Adımları</h2>
                        <ol className="qc-steps-ol">
                          {draft.stepsToReproduce.map((s, idx) => (
                            <li key={idx}>{s}</li>
                          ))}
                        </ol>
                      </div>

                      <div className="qc-two-col">
                        <div className="qc-subbox">
                          <h2 className="qc-section-kicker">Beklenen</h2>
                          <div>{draft.expectedResult}</div>
                        </div>
                        <div className="qc-subbox">
                          <h2 className="qc-section-kicker">Gerçekleşen</h2>
                          <div>{draft.actualResult}</div>
                        </div>
                      </div>

                      <div>
                        <h2 className="qc-section-kicker">Ön Değerlendirme</h2>
                        <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>{draft.triageReasoning}</div>
                      </div>

                      {draft.missingInformation.length > 0 && (
                        <div className="qc-subbox">
                          <h2 className="qc-section-kicker">Doğrulanması Önerilen Noktalar</h2>
                          <ul style={{ margin: 0, paddingLeft: 16, fontSize: 12.5, color: 'var(--text-secondary)' }}>
                            {draft.missingInformation.map((m, i) => (
                              <li key={i}>{m}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  ) : (
                    <pre className="qc-code">
                      {draftView === 'markdown' ? formatJiraCloudMarkdown(draft) : formatJiraWikiMarkup(draft)}
                    </pre>
                  )}
                </>
              )}
            </div>

            {/* GENİŞ EKRAN SAĞ ÖZET PANELİ (Sakin, sessiz canlı özet) */}
            <aside className="qc-aside" aria-label="Paket Özeti">
              <div className="qc-card qc-card-pad">
                <h2 className="qc-section-kicker">Paket Özeti</h2>
                <div className="qc-kv-row">
                  <span style={{ color: 'var(--text-secondary)' }}>Seçili kanıt</span>
                  <span className="qc-tabular" style={{ fontWeight: 600 }}>
                    {selectedCount} kategori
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
                    {screenshotFile?.blurredAreasCount ?? 0} alan
                  </span>
                </div>
                <div className="qc-kv-row">
                  <span style={{ color: 'var(--text-secondary)' }}>Çıktı hedefi</span>
                  <span style={{ fontWeight: 600 }}>
                    {prefs.outputFormat === 'markdown' ? 'Jira Cloud' : 'Jira Data Center'}
                  </span>
                </div>
              </div>
            </aside>
          </div>
        )}
      </main>

      {/* 4. YAPIŞKAN ALT ÇUBUK — Her adımda en fazla 1 birincil + 1 ikincil aksiyon */}
      {bundle && !showSettings && (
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
                <button type="button" className="qc-btn qc-btn-ghost" onClick={() => setStep(1)}>
                  <ArrowLeft size={14} /> Geri
                </button>
                <div className="qc-footer-right">
                  <button type="button" className="qc-btn qc-btn-primary" onClick={() => setStep(3)}>
                    Taslağı Hazırla <ArrowRight size={14} />
                  </button>
                </div>
              </>
            )}

            {step === 3 && (
              <>
                <button type="button" className="qc-btn qc-btn-ghost" onClick={() => setStep(2)}>
                  <ArrowLeft size={14} /> Geri
                </button>
                <div className="qc-footer-right">
                  <button type="button" className="qc-btn" onClick={handleDownloadZip}>
                    <Download size={14} /> .zip İndir
                  </button>
                  <button type="button" className="qc-btn qc-btn-primary" onClick={handleCopyDraft}>
                    <Copy size={14} />{' '}
                    {draftView === 'markdown' || (draftView === 'preview' && prefs.outputFormat === 'markdown')
                      ? 'Markdown Kopyala'
                      : 'Jira Wiki Kopyala'}
                  </button>
                </div>
              </>
            )}
          </div>
        </footer>
      )}

      {/* ODAKLI GÖRSEL BLUR MODALI */}
      {blurTargetId && screenshotFile?.dataUrl && (
        <BlurModal
          imageDataUrl={screenshotFile.dataUrl}
          onClose={() => setBlurTargetId(null)}
          onSave={(redactedUrl, count) => {
            setBundle((prev) =>
              prev
                ? {
                    ...prev,
                    files: prev.files.map((f) =>
                      f.id === blurTargetId
                        ? { ...f, dataUrl: redactedUrl, blurredAreasCount: count }
                        : f,
                    ),
                  }
                : prev,
            );
            setBlurTargetId(null);
            notify(count > 0 ? `${count} görsel alanı kalıcı olarak gizlendi` : 'Görsel güncellendi');
          }}
        />
      )}

      {toast && (
        <div className="qc-toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </div>
  );
}
