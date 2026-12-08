import { Check } from 'lucide-react';
import type { EvidenceSelection, FlowStep } from '../flow-types.js';
import type { PrivacyReviewState } from '../review-scope.js';

export interface ShareSummaryProps {
  selected: EvidenceSelection;
  /** Maskelenmiş paketten sayılanlar: gerçekten gidecek olan budur. */
  screenshotCount: number;
  blurredAreas: number;
  networkCount: number;
  networkRequestCount?: number;
  consoleCount: number;
  stepCount: number;
  /** Elle düzenlenen rapor adımları, kanıt olarak seçilen otomatik adımlardan bağımsızdır. */
  reportStepCount?: number | undefined;
  /** Ekran görüntüsü dışındaki ek dosyalar (log, HAR…). */
  otherFileCount: number;
  /** Maskelenmiş sayfa adresi; taslağa her zaman girer (seçilebilir değil, bu yüzden görünür olmalı). */
  pageUrl: string | undefined;
  privacyReview: PrivacyReviewState;
  onEdit: (step: FlowStep) => void;
}

/**
 * "Paylaşılacaklar": kopyala/.zip/Jira öncesi gerçekten gidecek olanın kısa özeti (gerçek paket sayıları).
 * Gidecek her kategori bir çip; çıkarılan kategori "dahil değil" diye yine görünür. Tek "Değiştir" kapsam
 * seçimine (Adım 1) döner. Gizlilik satırları katlanmaz ve yanlış güvence vermez: alan gizlenmediyse bunu söyler; kontrol yalnızca
 * yapıldıysa yazılır (yapılmadığını Adım 3'ün uyarısı söyler, iki kez söylenmez).
 */
export function ShareSummary({
  selected,
  screenshotCount,
  blurredAreas,
  networkCount,
  networkRequestCount = 0,
  consoleCount,
  stepCount,
  reportStepCount,
  otherFileCount,
  pageUrl,
  privacyReview,
  onEdit,
}: ShareSummaryProps) {
  const steps = reportStepCount === undefined
    ? (selected.steps ? `${stepCount} adım` : 'Adımlar dahil değil')
    : (selected.steps ? `${stepCount} kayıtlı adım` : 'Kayıtlı adımlar dahil değil');
  const chips = [
    !selected.screenshot ? 'Ekran görüntüsü dahil değil' : screenshotCount === 0 ? 'Görsel yok' : `${screenshotCount} görsel`,
    selected.errors ? `${networkCount} ağ, ${consoleCount} konsol hatası` : 'Hatalar dahil değil',
    networkRequestCount > 0 ? `${networkRequestCount} ağ isteği` : null,
    steps,
    reportStepCount === undefined ? null : `${reportStepCount} rapor adımı`,
    !selected.files ? 'Ek dosyalar dahil değil' : otherFileCount > 0 ? `${otherFileCount} ek dosya` : null,
  ].filter((c): c is string => c !== null);
  return (
    <section
      className={`qc-card qc-card-pad qc-stack qc-gap-3${privacyReview === 'done' ? ' is-sealed' : ''}`}
      aria-labelledby="share-summary-title"
    >
      <div className="qc-handoff-row">
        <h2 id="share-summary-title" className="qc-section-kicker qc-m-0">
          Paylaşılacaklar
          {privacyReview === 'done' && <Check size={13} className="qc-sealed-mark" aria-hidden="true" />}
        </h2>
        <button type="button" className="qc-link-btn" aria-label="Paylaşılacakları değiştir" onClick={() => onEdit(1)}>
          Değiştir
        </button>
      </div>
      <ul className="qc-share-list qc-wrap-row">
        {chips.map((c) => (
          <li key={c} className="qc-pill">
            {c}
          </li>
        ))}
      </ul>
      <div className="qc-row-meta qc-mt-0">
        {selected.screenshot && screenshotCount > 0 && (
          <div className="qc-text-1 qc-fw-600">
            {blurredAreas > 0 ? `Görselde ${blurredAreas} alan gizlendi.` : 'Görselde alan gizlenmedi.'}
          </div>
        )}
        {/* Yapılmadıysa ya da kapsam değiştiyse bunu Adım 3'ün uyarısı eylemiyle birlikte bir kez söyler */}
        {privacyReview === 'done' && <div>Gizlilik kontrolü yapıldı.</div>}
        <div>Sayfa adresi: {pageUrl ?? 'yok'}</div>
      </div>
    </section>
  );
}
