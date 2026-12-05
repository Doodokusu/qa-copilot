import type { ComponentProps } from 'react';
import { Circle, Lock, Upload } from 'lucide-react';
import { MAX_BUNDLE_SCREENSHOTS, type EvidenceFile } from '@qa-copilot/core';
import type { LiveSessionSnapshot } from '../host-bridge.js';
import { LiveSessionPanel } from './LiveSessionPanel.js';

type LivePanelProps = ComponentProps<typeof LiveSessionPanel>;

export interface OnboardingViewProps {
  isExtension: boolean;
  liveSession: LiveSessionSnapshot;
  liveScreenshots: EvidenceFile[];
  capturingLive: boolean;
  /** Köprü ekran görüntüsü çekmeyi / sekmeye dönmeyi desteklemiyorsa undefined (düğme gizlenir). */
  onCaptureScreenshot: LivePanelProps['onCaptureScreenshot'];
  onFocusTab: LivePanelProps['onFocusTab'];
  /** İzleme listesi açıksa listedeki adres sayısı. */
  trackedCount?: number | undefined;
  onRemoveScreenshot: LivePanelProps['onRemoveScreenshot'];
  onCaptureBug: LivePanelProps['onCapture'];
  onStopLive: LivePanelProps['onStop'];
  onStartLive: () => void;
  isDragOver: boolean;
  onDragOverChange: (value: boolean) => void;
  onFilesDropped: (files: FileList) => void;
  onOpenFilePicker: () => void;
  /** Platforma göre yapıştırma kısayolu metni (ör. ⌘V / Ctrl+V). */
  pasteShortcut: string;
  onStartSample: () => void;
}

/** İlk açılış: canlı kayıt (eklenti), dosya bırakma alanı, örnek vaka ve "Nasıl işler?" özeti. */
export function OnboardingView({
  isExtension,
  liveSession,
  liveScreenshots,
  capturingLive,
  onCaptureScreenshot,
  onFocusTab,
  onRemoveScreenshot,
  onCaptureBug,
  onStopLive,
  onStartLive,
  isDragOver,
  onDragOverChange,
  onFilesDropped,
  onOpenFilePicker,
  pasteShortcut,
  onStartSample,
  trackedCount,
}: OnboardingViewProps) {
  return (
    <section className="qc-onboarding" aria-labelledby="start-heading">
      <div className="qc-onboarding-main">
        <div>
          <h1 id="start-heading" className="qc-page-title">
            {isExtension && liveSession.recording
              ? 'Canlı test kaydı sürüyor'
              : 'Yeni bulgu kaydı oluştur'}
          </h1>
          <p className="qc-page-sub">
            {isExtension && liveSession.recording
              ? 'İstediğin kadar ekran görüntüsü ekle; hazır olunca bulguyu incele.'
              : isExtension
                ? 'Aktif sekmede sessiz kayıt başlat veya dosya bırak.'
                : 'Ekran görüntüsü veya log bırak, gerisini biz hazırlayalım.'}
          </p>
        </div>

        {isExtension &&
          (liveSession.recording ? (
            <LiveSessionPanel
              session={liveSession}
              screenshots={liveScreenshots}
              maxScreenshots={MAX_BUNDLE_SCREENSHOTS}
              capturing={capturingLive}
              onCaptureScreenshot={onCaptureScreenshot}
              onRemoveScreenshot={onRemoveScreenshot}
              onCapture={onCaptureBug}
              onStop={onStopLive}
              onFocusTab={onFocusTab}
              trackedCount={trackedCount}
            />
          ) : (
            <button type="button" className="qc-btn qc-btn-primary qc-btn-lg" onClick={onStartLive}>
              <Circle size={14} aria-hidden="true" /> Aktif Sekmede Kaydı Başlat
            </button>
          ))}

        <div
          className={`qc-dropzone ${isDragOver ? 'is-dragover' : ''}`}
          role="button"
          tabIndex={0}
          onClick={() => onOpenFilePicker()}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onOpenFilePicker();
            }
          }}
          onDragOver={(e) => {
            e.preventDefault();
            onDragOverChange(true);
          }}
          onDragLeave={() => onDragOverChange(false)}
          onDrop={(e) => {
            e.preventDefault();
            onDragOverChange(false);
            onFilesDropped(e.dataTransfer.files);
          }}
        >
          {/* "İz" motifi: kayıt hattı ve ucunda düğüm (süs; ekran okuyucudan gizli) */}
          <svg className="qc-dropzone-trace" viewBox="0 0 120 16" aria-hidden="true">
            <path d="M2 8h30l6-5 8 10 6-5h58" />
            <circle cx="112" cy="8" r="3" />
          </svg>
          <span className="qc-dropzone-icon" aria-hidden="true">
            <Upload size={18} />
          </span>
          <span className="qc-dropzone-title">
            Dosya seç, buraya bırak veya {pasteShortcut} ile yapıştır
          </span>
          <span className="qc-dropzone-hint">Ekran görüntüsü (PNG/JPG), ağ kaydı (HAR), cURL veya mobil log</span>
        </div>

        <div style={{ display: 'flex', justifyContent: 'center' }}>
          <button type="button" className="qc-btn" onClick={onStartSample}>
            Örnek vakayla dene
          </button>
        </div>

        <div className="qc-steps-hint">1. Yakala · 2. Gizliliği kontrol et · 3. Paylaş</div>

        {/* Canlı kayıt panelinde aynı güvence zaten var; iki kez söylenmez */}
        {!(isExtension && liveSession.recording) && (
          <div className="qc-trust-line">
            <Lock size={13} aria-hidden="true" />
            <span>Hassas veriler bilgisayarından çıkmadan otomatik maskelenir.</span>
          </div>
        )}
      </div>

      <aside className="qc-onboarding-aside" aria-label="Rehber özeti">
        <div className="qc-card qc-card-pad qc-stack qc-gap-14">
          <h2 className="qc-section-kicker qc-m-0">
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
            <span className="qc-section-kicker qc-m-0">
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
  );
}
