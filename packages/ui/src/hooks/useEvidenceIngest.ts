import { useEffect, type Dispatch, type SetStateAction } from 'react';
import { MAX_BUNDLE_SCREENSHOTS, effectiveTrackedEndpoints, resolveCaptureSettings, type EvidenceBundle, type TeamConfig } from '@qa-copilot/core';
import { stripImageMetadataFromDataUrl } from '@qa-copilot/jira-kit';
import type { EvidenceSelection, FlowStep } from '../flow-types.js';
import { panelBrowserEnvironment } from '../platform.js';
import { MAX_TEXT_INGEST_BYTES, ingestEvidenceText, mergeIngestResult, newEvidenceId, type IngestResult } from '../ingest.js';

/**
 * Boş paket. Ortam varsayılan olarak paneli açan tarayıcıdır; içe aktarılan kayıt (HAR) kendi kaynağını
 * taşıyorsa o kullanılır: HAR başka bir makinede, başka bir tarayıcıda kaydedilmiş olabilir.
 */
function createEmptyBundle(
  channel: 'web' | 'mobile' | 'api' = 'api',
  sourceEnvironment?: IngestResult['environment'],
): EvidenceBundle {
  return {
    id: newEvidenceId('bundle'),
    createdAt: new Date().toISOString(),
    channel,
    environment: {
      platform: channel,
      ...(sourceEnvironment ?? panelBrowserEnvironment()),
    },
    steps: [],
    networkErrors: [],
    consoleErrors: [],
    files: [],
    noiseFilteredCount: 0,
  };
}

export interface UseEvidenceIngestArgs {
  /** Şema doğrulamalı paket kurucusu (AGENTS.md §2) — ham `setState` değildir. */
  setBundle: (update: SetStateAction<EvidenceBundle | null>) => void;
  setSelected: Dispatch<SetStateAction<EvidenceSelection>>;
  setInlineAlert: Dispatch<SetStateAction<{ text: string; tone: 'warn' | 'danger' } | null>>;
  setStep: Dispatch<SetStateAction<FlowStep>>;
  notify: (message: string) => void;
  teamConfig: TeamConfig | null;
  /** Ayarlar/Jira/blur/kılavuz açıkken global yapıştırma yok sayılır (kullanıcı başka bir işte). */
  pasteBlocked: boolean;
}

/**
 * Kanıt alımı: dosya seçici/sürükle-bırak, yapıştırılan metin (cURL/HAR/log) ve global ⌘V / Ctrl+V.
 *
 * Davranış AppShell'den birebir taşındı (DOM eşitliği kanıtlı). Değişmezler: EXIF/GPS görsel yüklenir yüklenmez
 * silinir; ayrıştırma hataları sessizce yutulmaz (`notice` kullanıcıya gösterilir); görsel sayısı
 * `MAX_BUNDLE_SCREENSHOTS` ile sınırlıdır; metin/dosya alanında yazarken yapıştırma yakalanmaz.
 */
const NON_TEXT_INPUT_TYPES = new Set(['checkbox', 'radio', 'button', 'submit', 'reset', 'file', 'range', 'color']);

function extractClipboardFiles(data: DataTransfer | null): File[] {
  if (!data) return [];
  if (data.files && data.files.length > 0) return Array.from(data.files);
  if (!data.items) return [];
  const out: File[] = [];
  for (const item of Array.from(data.items)) {
    if (item.kind !== 'file') continue;
    const f = item.getAsFile();
    if (f) out.push(f);
  }
  return out;
}

export function useEvidenceIngest({
  setBundle,
  setSelected,
  setInlineAlert,
  setStep,
  notify,
  teamConfig,
  pasteBlocked,
}: UseEvidenceIngestArgs) {
  function handleIngestFiles(fileList: FileList | readonly File[] | null) {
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
            // Eylem isteyen uyarı ekranda kalır; aynı mesaj bildirimle yinelenmez
            setInlineAlert({
              text: `En fazla ${MAX_BUNDLE_SCREENSHOTS} ekran görüntüsü eklenebilir; öncekilerden birini çıkarıp yenisini ekleyebilirsin.`,
              tone: 'warn',
            });
            return;
          }
          setSelected((s) => (s.screenshot ? s : { ...s, screenshot: true }));
          setStep(1);
          notify(`${file.name} eklendi`);
        };
        reader.readAsDataURL(file);
        return;
      }

      if (file.size > MAX_TEXT_INGEST_BYTES) {
        // Tüm dosyayı belleğe okumadan reddet; HAR'ı ilgili isteklerle sınırlamak kullanıcıda
        const limitMb = Math.round(MAX_TEXT_INGEST_BYTES / 1048576);
        const sizeMb = Math.round(file.size / 1048576);
        setInlineAlert({
          text: `"${file.name}" çok büyük (${sizeMb} MB; üst sınır ${limitMb} MB). HAR'ı yalnızca ilgili isteklerle dışa aktarıp tekrar dene.`,
          tone: 'warn',
        });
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
        trackedEndpoints: effectiveTrackedEndpoints(resolvedCapture),
      },
      performanceThresholds: teamConfig?.capture.performance,
    });
    if (result.files.length === 0) {
      setInlineAlert({ text: result.notice, tone: 'warn' });
      return;
    }
    const defaultChannel = result.files.some((f) => f.kind === 'logcat') ? 'mobile' : 'api';
    setBundle((prev) => {
      // İkinci HAR/log aynı `har-1`/`log-1` kimliğini üretir; birleştirme çakışanı yeniden adlar
      // Var olan paketin (canlı kayıt) yakalanan ortamı korunur; HAR yalnızca kanıt ekler
      return mergeIngestResult(prev ?? createEmptyBundle(defaultChannel, result.environment), result);
    });
    // Tek mesaj, tek yer: uyarı gerekiyorsa satır içinde kalır, gerekmiyorsa kısa bildirim yeter
    if (result.level === 'warn') {
      setInlineAlert({ text: result.notice, tone: 'warn' });
    } else {
      setInlineAlert(null);
      notify(result.notice);
    }
    setStep(1);
  }

  // Global ⌘V / Ctrl+V ile ekran görüntüsü veya metin yapıştırma (yalnızca ana akışta)
  useEffect(() => {
    function onPaste(e: ClipboardEvent) {
      if (pasteBlocked) return;
      const target = e.target as HTMLElement | null;
      if (target) {
        const isTextInput =
          target.tagName === 'INPUT' &&
          !NON_TEXT_INPUT_TYPES.has((target as HTMLInputElement).type.toLowerCase());
        if (target.tagName === 'TEXTAREA' || target.isContentEditable || isTextInput) {
          return;
        }
      }
      const files = extractClipboardFiles(e.clipboardData);
      if (files.length > 0) {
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
  }, [pasteBlocked, teamConfig]);

  return { handleIngestFiles, ingestTextContent };
}
