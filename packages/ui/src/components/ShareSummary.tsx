import { Check } from 'lucide-react';
import type { EvidenceSelection, FlowStep } from '../flow-types.js';
import type { PrivacyReviewState } from '../review-scope.js';

export interface ShareSummaryProps {
  selected: EvidenceSelection;
  /** Maskelenmiş paketten sayılanlar: gerçekten gidecek olan budur. */
  screenshotCount: number;
  blurredAreas: number;
  networkCount: number;
  consoleCount: number;
  stepCount: number;
  /** Ekran görüntüsü dışındaki ek dosyalar (log, HAR…). */
  otherFileCount: number;
  /** Maskelenmiş sayfa adresi; taslağa her zaman girer (seçilebilir değil, bu yüzden görünür olmalı). */
  pageUrl: string | undefined;
  privacyReview: PrivacyReviewState;
  onEdit: (step: FlowStep) => void;
}

const NOT_INCLUDED = 'Pakete dahil değil';

/**
 * "Paylaşılacaklar": kopyala/.zip/Jira öncesi gerçekten gidecek olanın özeti (gerçek paket sayıları).
 * Seçilebilir kategoriler Adım 1'e dönüş bağlantısı taşır; adres ve gizlilik durumu yalnızca bilgidir.
 * Yanlış güvence yok: alan gizlenmediyse "alan gizlenmedi" yazar.
 */
export function ShareSummary({
  selected,
  screenshotCount,
  blurredAreas,
  networkCount,
  consoleCount,
  stepCount,
  otherFileCount,
  pageUrl,
  privacyReview,
  onEdit,
}: ShareSummaryProps) {
  const rows: { label: string; value: string; editable: boolean }[] = [
    {
      label: 'Ekran görüntüsü',
      value: !selected.screenshot
        ? NOT_INCLUDED
        : screenshotCount === 0
          ? 'Görsel yok'
          : `${screenshotCount} görsel · ${blurredAreas > 0 ? `${blurredAreas} alan gizlendi` : 'alan gizlenmedi'}`,
      editable: true,
    },
    {
      label: 'Hatalar',
      value: selected.errors ? `${networkCount} ağ, ${consoleCount} konsol` : NOT_INCLUDED,
      editable: true,
    },
    { label: 'Adımlar', value: selected.steps ? `${stepCount} adım` : NOT_INCLUDED, editable: true },
    {
      label: 'Ek dosyalar',
      value: !selected.files ? NOT_INCLUDED : otherFileCount === 0 ? 'Dosya yok' : `${otherFileCount} dosya`,
      editable: true,
    },
    { label: 'Sayfa adresi', value: pageUrl ?? 'Yok', editable: false },
    {
      label: 'Gizlilik kontrolü',
      value: privacyReview === 'done' ? 'Yapıldı' : privacyReview === 'stale' ? 'Kapsam değişti' : 'Yapılmadı',
      editable: false,
    },
  ];
  return (
    <section
      className={`qc-card qc-card-pad${privacyReview === 'done' ? ' is-sealed' : ''}`}
      aria-labelledby="share-summary-title"
    >
      <h2 id="share-summary-title" className="qc-section-kicker">
        Paylaşılacaklar
        {privacyReview === 'done' && <Check size={13} className="qc-sealed-mark" aria-hidden="true" />}
      </h2>
      <ul className="qc-share-list">
        {rows.map((r) => (
          <li key={r.label} className="qc-kv-row">
            <span className="qc-text-2">{r.label}</span>
            <span className="qc-share-val">
              <span className="qc-fw-600">{r.value}</span>
              {r.editable && (
                <button
                  type="button"
                  className="qc-link-btn"
                  aria-label={`Değiştir: ${r.label}`}
                  onClick={() => onEdit(1)}
                >
                  Değiştir
                </button>
              )}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
