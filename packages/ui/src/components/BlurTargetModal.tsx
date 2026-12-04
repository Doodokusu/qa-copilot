import { BlurModal } from './BlurModal.js';
import type { BundleSetter } from '../flow-types.js';

export interface BlurTargetModalProps {
  /** Gizlenecek görselin kimliği ve (maskeleme öncesi) veri adresi. */
  targetId: string;
  imageDataUrl: string;
  setBundle: BundleSetter;
  onClose: () => void;
  notify: (message: string) => void;
}

/** Odaklı görsel gizleme penceresi: kaydedince paketteki dosyayı günceller ve sonucu bildirir. */
export function BlurTargetModal({ targetId, imageDataUrl, setBundle, onClose, notify }: BlurTargetModalProps) {
  return (
    <BlurModal
      imageDataUrl={imageDataUrl}
      onClose={onClose}
      onSave={(redactedUrl, count, summary) => {
        const comma = redactedUrl.indexOf(',');
        const approxBytes = comma >= 0 ? Math.round(((redactedUrl.length - comma - 1) * 3) / 4) : undefined;
        const highlighted = summary?.highlightedAreasCount ?? 0;
        setBundle((prev) =>
          prev
            ? {
                ...prev,
                files: prev.files.map((f) =>
                  f.id === targetId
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
        onClose();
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
  );
}
