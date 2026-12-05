import { EyeOff, ShieldCheck } from 'lucide-react';
import type { EvidenceFile } from '@qa-copilot/core';
import type { RedactionReport } from '@qa-copilot/redaction';
import { describeRedactionLocation, type RedactionLocationContext } from '../redaction-location.js';
import { formatRedactionCategory } from './EvidenceInspectors.js';
import { HelpTip } from './HelpTip.js';
import { StateView } from './StateView.js';

export interface PrivacyReviewStepProps {
  /** Yerel maskeleme raporu (kategori sayıları ve tek tek bulgular). */
  report: RedactionReport;
  /** Maskelenmiş paket: bulgunun yeri (hangi istek, hangi dosya) buradan testçi diline çevrilir. */
  maskedBundle: RedactionLocationContext;
  totalRedactions: number;
  screenshotFiles: EvidenceFile[];
  /** Adım 1'de "Ekran görüntüsü" kategorisi seçili mi (seçili değilse görsel gizliliği kartı gösterilmez). */
  screenshotSelected: boolean;
  totalBlurredAreas: number;
  redactionCategoryFilter: string | null;
  onCategoryFilterChange: (category: string | null) => void;
  /** Bir görselde alan gizleme penceresini açar. */
  onBlurTarget: (fileId: string) => void;
}

/** Adım 2: temizlenen hassas verilerin kontrolü (görsel gizliliği, kategori filtresi, bulgu listesi). */
export function PrivacyReviewStep({
  report,
  maskedBundle,
  totalRedactions,
  screenshotFiles,
  screenshotSelected,
  totalBlurredAreas,
  redactionCategoryFilter,
  onCategoryFilterChange,
  onBlurTarget,
}: PrivacyReviewStepProps) {
  return (
    <>
      <div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <h1 className="qc-page-title" tabIndex={-1}>Temizlenen hassas verileri kontrol et</h1>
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

      {screenshotFiles.some((f) => Boolean(f.dataUrl)) && screenshotSelected && (() => {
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
                onClick={() => onBlurTarget(single.id)}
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
                    <div className="qc-row-meta qc-mt-0">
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
                    onClick={() => onBlurTarget(shot.id)}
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
        const categoryEntries = Object.entries(report.byCategory).filter(
          ([, count]) => count > 0,
        );
        const activeFilter =
          redactionCategoryFilter &&
          categoryEntries.some(([cat]) => cat === redactionCategoryFilter)
            ? redactionCategoryFilter
            : null;
        const visibleFindings = activeFilter
          ? report.findings.filter((f) => f.category === activeFilter)
          : report.findings;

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
                  onClick={() => onCategoryFilterChange(null)}
                >
                  Tümü ({report.findings.length})
                </button>
                {categoryEntries.map(([category, count]) => (
                  <button
                    key={category}
                    type="button"
                    className="qc-filter-chip"
                    aria-pressed={activeFilter === category}
                    onClick={() =>
                      onCategoryFilterChange(activeFilter === category ? null : category)
                    }
                  >
                    {formatRedactionCategory(category)} ({count})
                  </button>
                ))}
              </div>
            )}

            <div className="qc-card is-focus">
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
                        <span className="qc-row-meta qc-mt-0">
                          Önizleme: <span className="qc-mono">{f.previewMasked}</span>
                        </span>
                      </div>
                      <div className="qc-row-meta" style={{ marginTop: 4 }}>
                        {describeRedactionLocation(f.location, maskedBundle)}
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
  );
}
