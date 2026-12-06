import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { MAX_BUNDLE_SCREENSHOTS, type EvidenceBundle, type EvidenceFile, type FindingReview } from '@qa-copilot/core';
import { screenshotIssueMessage } from '../capture-hints.js';
import type { EvidenceSelection, FlowStep } from '../flow-types.js';
import type { HostBridge, LiveSessionSnapshot } from '../host-bridge.js';
import { dedupeBundleEvidenceIds } from '../ingest.js';

export interface UseLiveSessionArgs {
  bridge: HostBridge;
  bundle: EvidenceBundle | null;
  review: FindingReview | null;
  restoreReview: (review: FindingReview) => void;
  /** Şema doğrulamalı paket kurucusu (AGENTS.md §2) — ham `setState` değildir. */
  setBundle: (update: SetStateAction<EvidenceBundle | null>) => void;
  setSelected: Dispatch<SetStateAction<EvidenceSelection>>;
  setInlineAlert: Dispatch<SetStateAction<{ text: string; tone: 'warn' | 'danger' } | null>>;
  setStep: Dispatch<SetStateAction<FlowStep>>;
  setShowSettings: Dispatch<SetStateAction<boolean>>;
  notify: (message: string) => void;
  resetDraftOverrides: () => void;
}

/**
 * Canlı eklenti kayıt oturumu + yakalanan/saklanan paketin yaşam döngüsü.
 *
 * Davranış AppShell'den birebir taşındı (DOM eşitliği kanıtlı). Kritik değişmezler:
 * - `lastAppliedCaptureIdRef`: aynı yakalama paketi hem RPC yanıtı hem BUG_CAPTURED yayınıyla gelirse bir kez uygulanır
 *   (aksi hâlde ikinci uygulama `resetDraftOverrides` ile satır içi uyarıyı siler).
 * - `lastAppliedShotIdRef`: aynı ekran görüntüsü hem yanıt hem yayınla gelirse bir kez eklenir.
 * - `skipNextPersistRef`: geri yüklenen/yakalanan paket hemen geri yazılmaz.
 * - Efekt sırası: bekleyen paketi geri yükle → paketi kalıcılaştır → eklenti abonelikleri.
 */
export function useLiveSession({
  bridge,
  bundle,
  review,
  restoreReview,
  setBundle,
  setSelected,
  setInlineAlert,
  setStep,
  setShowSettings,
  notify,
  resetDraftOverrides,
}: UseLiveSessionArgs) {
  const [liveSession, setLiveSession] = useState<LiveSessionSnapshot>({
    recording: false,
    stepsCount: 0,
    errorsCount: 0,
    noiseFilteredCount: 0,
    screenshotsCount: 0,
  });
  const [liveScreenshots, setLiveScreenshots] = useState<EvidenceFile[]>([]);
  const [capturingLive, setCapturingLive] = useState(false);
  const bundleRef = useRef<EvidenceBundle | null>(bundle);
  bundleRef.current = bundle;
  const skipNextPersistRef = useRef(false);
  const lastSavedReview = useRef<string | null>(null);
  const lastAppliedCaptureIdRef = useRef<string | null>(null);
  const lastAppliedShotIdRef = useRef<string | null>(null);
  const screenshotFilesCount = bundle ? bundle.files.filter((f) => f.kind === 'screenshot').length : 0;

  // Panel kapalıyken (kısayol) veya önceki oturumda yakalanan son bulgu geri yüklenir; canlı bulgu varsa ezilmez
  useEffect(() => {
    if (!bridge.loadPendingBundle) return;
    let cancelled = false;
    bridge
      .loadPendingBundle()
      .then((restored) => {
        if (cancelled || !restored || bundleRef.current) return;
        skipNextPersistRef.current = true;
        setBundle(dedupeBundleEvidenceIds(restored.bundle));
        if (restored.review) {
          lastSavedReview.current = JSON.stringify(restored.review);
          restoreReview(restored.review);
        }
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
    void bridge.savePendingBundle(bundle).catch(() => {
      if (bundleRef.current?.id === bundle.id) {
        setInlineAlert({ text: 'Kanıt paketi kaydedilemedi.', tone: 'warn' });
      }
    });
  }, [bundle, bridge]);

  useEffect(() => {
    if (!review || !bridge.saveFindingReview) return;
    const snapshot = JSON.stringify(review);
    if (lastSavedReview.current === snapshot) return;
    lastSavedReview.current = snapshot;
    void bridge.saveFindingReview(review).catch(() => {
      if (lastSavedReview.current !== snapshot || bundleRef.current?.id !== review.bundleId) return;
      lastSavedReview.current = null;
      setInlineAlert({ text: 'Bulgu taslağı kaydedilemedi.', tone: 'warn' });
    });
  }, [review, bridge, setInlineAlert]);

  async function applyCapturedLiveBundle(captured: EvidenceBundle) {
    if (lastAppliedCaptureIdRef.current === captured.id) return;
    lastAppliedCaptureIdRef.current = captured.id;
    skipNextPersistRef.current = true;
    setBundle(dedupeBundleEvidenceIds(captured));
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
    if (screenshotFilesCount >= MAX_BUNDLE_SCREENSHOTS) {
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
      let nextCount = screenshotFilesCount + 1;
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

  /** "Yeni kayıt": önceki yakalama/görsel kimlikleri unutulur ve oturum görselleri atılır. */
  function resetLiveForNewRecord() {
    lastSavedReview.current = null;
    lastAppliedCaptureIdRef.current = null;
    lastAppliedShotIdRef.current = null;
    setLiveScreenshots([]);
  }

  return {
    liveSession,
    liveScreenshots,
    capturingLive,
    handleStartLiveSession,
    handleStopLiveSession,
    handleCaptureLiveScreenshot,
    handleRemoveLiveScreenshot,
    handleCaptureBundleScreenshot,
    handleCaptureLiveBug,
    resetLiveForNewRecord,
  };
}
