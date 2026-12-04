import { Check, ShieldCheck } from 'lucide-react';
import { FINDING_CATEGORY_LABELS, type EvidenceBundle, type FindingCategory } from '@qa-copilot/core';
import { CHANNEL_LABEL_TR, type FlowStep } from '../flow-types.js';

export interface BundleSummaryAsideProps {
  bundle: EvidenceBundle;
  step: FlowStep;
  selectedCount: number;
  activeErrorCount: number;
  totalRedactions: number;
  screenshotCount: number;
  totalBlurredAreas: number;
  /** Taslak henüz yoksa undefined ("Genel" gösterilir). */
  findingCategory?: FindingCategory | undefined;
  /** Rapor az önce panoya kopyalandı (kısa süreli başarı anı). */
  reportCopied?: boolean;
}

/** Geniş ekran sağ özet paneli: canlı paket özeti (sakin, yalnızca okunur). */
export function BundleSummaryAside({
  bundle,
  step,
  selectedCount,
  activeErrorCount,
  totalRedactions,
  screenshotCount,
  totalBlurredAreas,
  findingCategory,
  reportCopied = false,
}: BundleSummaryAsideProps) {
  return (
    <aside className="qc-aside" aria-label="Paket Özeti">
      <div className="qc-card qc-card-pad">
        <h2 className="qc-section-kicker">Paket Özeti</h2>
        {/* Ürünün asıl vaadi öne çıkar: kaç hassas veri yerelde maskelendi */}
        <div className="qc-summary-hero">
          <span
            className="qc-summary-figure qc-tabular"
            style={{ color: totalRedactions > 0 ? 'var(--status-safe)' : 'var(--text-primary)' }}
          >
            {totalRedactions}
          </span>
          <span className="qc-summary-caption">
            <ShieldCheck size={13} aria-hidden="true" />
            {totalRedactions > 0 ? 'hassas veri yerelde maskelendi' : 'maskelenecek hassas veri bulunmadı'}
          </span>
        </div>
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
          <span style={{ color: 'var(--text-secondary)' }}>Görsel gizleme</span>
          <span className="qc-tabular" style={{ fontWeight: 600 }}>
            {screenshotCount > 1
              ? `${screenshotCount} görsel, ${totalBlurredAreas} alan`
              : `${totalBlurredAreas} alan`}
          </span>
        </div>
        <div className="qc-kv-row">
          <span style={{ color: 'var(--text-secondary)' }}>Bulgu türü</span>
          <span style={{ fontWeight: 600 }}>
            {findingCategory ? FINDING_CATEGORY_LABELS[findingCategory] : 'Genel'}
          </span>
        </div>
        <div className="qc-aside-sub">
          <span className="qc-row-meta qc-aside-status" style={{ marginTop: 0 }}>
            {step === 3 && (
              <Check
                size={13}
                className={reportCopied ? 'qc-pop' : undefined}
                style={{ color: 'var(--status-safe)' }}
                aria-hidden="true"
              />
            )}
            {step === 1
              ? 'Sıradaki: Gizlilik kontrolü'
              : step === 2
                ? 'Sıradaki: Bulgu kaydını oluştur'
                : reportCopied
                  ? 'Rapor panoya kopyalandı'
                  : 'Kopyalamaya veya .zip indirmeye hazır'}
          </span>
        </div>
      </div>
    </aside>
  );
}
