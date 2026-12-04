import { Sparkles, X } from 'lucide-react';
import { StateView } from './StateView.js';

export interface AiAssistPanelProps {
  providerLabel: string;
  /** Bulut sağlayıcı için oturum anahtarı yok: üretim yerine Ayarlar bağlantısı gösterilir. */
  needsKey: boolean;
  generating: boolean;
  /** AI taslağı aktif (yerel taslağa dönüş bağlantısı gösterilir). */
  hasExternalDraft: boolean;
  aiNotice: string | null;
  canSendScreenshot: boolean;
  sendScreenshot: boolean;
  onSendScreenshotChange: (value: boolean) => void;
  /** İstekte ekran görüntüsü fiilen gidiyor (yükleme metni buna göre değişir). */
  sendsScreenshot: boolean;
  sanitizedImageCount: number;
  hasUnblurredImage: boolean;
  unblurredImageCount: number;
  firstUnblurredImageId: string | undefined;
  onOpenSettings: () => void;
  onCancel: () => void;
  onGenerate: () => void;
  onRevertToLocal: () => void;
  onBlurTarget: (fileId: string) => void;
}

/**
 * Canlı AI sağlayıcısıyla "AI ile Geliştir" paneli. Ekran görüntüsü yalnızca açık rıza (onay kutusu) ile gider;
 * gizlenen alan yoksa uyarı gösterilir (AGENTS.md §3).
 */
export function AiAssistPanel({
  providerLabel,
  needsKey,
  generating: generatingAi,
  hasExternalDraft,
  aiNotice,
  canSendScreenshot,
  sendScreenshot,
  onSendScreenshotChange,
  sendsScreenshot,
  sanitizedImageCount,
  hasUnblurredImage,
  unblurredImageCount,
  firstUnblurredImageId,
  onOpenSettings,
  onCancel,
  onGenerate,
  onRevertToLocal,
  onBlurTarget,
}: AiAssistPanelProps) {
  return (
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
          {providerLabel}
        </span>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
          {needsKey ? (
            <button
              type="button"
              className="qc-link-btn"
              onClick={() => onOpenSettings()}
            >
              Ayarlar&apos;dan API anahtarı gir
            </button>
          ) : generatingAi ? (
            <button
              type="button"
              className="qc-btn qc-btn-sm qc-btn-ghost"
              onClick={() => onCancel()}
            >
              <X size={13} aria-hidden="true" /> İptal
            </button>
          ) : (
            <button
              type="button"
              className="qc-btn qc-btn-sm"
              onClick={() => onGenerate()}
            >
              <Sparkles size={13} aria-hidden="true" /> AI ile Geliştir
            </button>
          )}
          {hasExternalDraft && !generatingAi && (
            <button
              type="button"
              className="qc-link-btn"
              onClick={onRevertToLocal}
            >
              Yerel taslağa dön
            </button>
          )}
        </div>
      </div>
      {canSendScreenshot && (
        <div className="qc-stack" style={{ gap: 6 }}>
          <label className="qc-check-chip" htmlFor="ai-send-shot">
            <input
              id="ai-send-shot"
              type="checkbox"
              className="qc-checkbox"
              style={{ marginTop: 0 }}
              checked={sendScreenshot}
              onChange={(e) => onSendScreenshotChange(e.target.checked)}
            />
            <span>
              {sanitizedImageCount > 1
                ? `Ekran görüntülerini de gönder (${Math.min(sanitizedImageCount, 3)})`
                : 'Ekran görüntüsünü de gönder'}
            </span>
          </label>
          {sendScreenshot && sanitizedImageCount > 3 && (
            <div className="qc-row-meta" style={{ marginTop: 0 }}>
              AI isteğine ilk 3 ekran görüntüsü eklenir.
            </div>
          )}
          {sendScreenshot && hasUnblurredImage && (
            <div className="qc-mask-warn" role="status" style={{ marginTop: 0 }}>
              <span>
                {sanitizedImageCount > 1
                  ? `${unblurredImageCount} görselde gizlenen alan yok; okunur veriler gönderilebilir.`
                  : 'Görselde gizlenen alan yok; okunur veriler gönderilebilir.'}
              </span>{' '}
              {firstUnblurredImageId && (
                <button
                  type="button"
                  className="qc-link-btn"
                  aria-label="Gönderilecek görselde alan gizle"
                  onClick={() => onBlurTarget(firstUnblurredImageId)}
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
            sendsScreenshot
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
  );
}
