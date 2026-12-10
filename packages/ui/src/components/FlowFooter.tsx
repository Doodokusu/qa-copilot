import { ArrowLeft, ArrowRight, Check, Copy, Download } from 'lucide-react';
import type { CopyFormat, FlowStep } from '../flow-types.js';

export interface FlowFooterProps {
  step: FlowStep;
  selectedCount: number;
  copiedDraft: boolean;
  /** .zip az önce indirildi: düğme 2 sn "İndirildi" der (onay yerinde görünür). */
  zipSaved?: boolean | undefined;
  copyFormat: CopyFormat;
  onStepChange: (step: FlowStep) => void;
  onDownloadZip: () => void;
  onCopyDraft: () => void;
}

/** Yapışkan alt çubuk: her adımda en fazla 1 birincil + 1 ikincil aksiyon. */
export function FlowFooter({
  step,
  selectedCount,
  copiedDraft,
  zipSaved = false,
  copyFormat,
  onStepChange,
  onDownloadZip,
  onCopyDraft,
}: FlowFooterProps) {
  return (
    <footer className="qc-footer">
      <div className="qc-footer-inner">
        {step === 1 && (
          <>
            <div className="qc-footer-left">
              <span>{selectedCount} kategori seçili</span>
            </div>
            <div className="qc-footer-right">
              <button type="button" className="qc-btn qc-btn-primary" onClick={() => onStepChange(2)}>
                Kontrol Et <ArrowRight size={14} />
              </button>
            </div>
          </>
        )}

        {step === 2 && (
          <>
            <button
              type="button"
              className="qc-btn qc-btn-ghost qc-btn-collapse-sm"
              aria-label="Geri"
              onClick={() => onStepChange(1)}
            >
              <ArrowLeft size={14} aria-hidden="true" /> <span className="qc-btn-label">Geri</span>
            </button>
            <div className="qc-footer-right">
              <button type="button" className="qc-btn qc-btn-primary" onClick={() => onStepChange(3)}>
                Bulgu kaydını hazırla <ArrowRight size={14} />
              </button>
            </div>
          </>
        )}

        {step === 3 && (
          <>
            <button
              type="button"
              className="qc-btn qc-btn-ghost qc-btn-collapse-sm"
              aria-label="Geri"
              onClick={() => onStepChange(2)}
            >
              <ArrowLeft size={14} aria-hidden="true" /> <span className="qc-btn-label">Geri</span>
            </button>
            <div className="qc-footer-right">
              <button type="button" className="qc-btn" onClick={onDownloadZip}>
                {zipSaved ? <Check size={14} className="qc-pop" /> : <Download size={14} />}{' '}
                {zipSaved ? 'İndirildi' : '.zip indir'}
              </button>
              <button type="button" className="qc-btn qc-btn-primary" onClick={onCopyDraft}>
                {copiedDraft ? <Check size={14} className="qc-pop" /> : <Copy size={14} />}{' '}
                {copiedDraft
                  ? 'Kopyalandı'
                  : copyFormat === 'plain'
                    ? 'Metin kopyala'
                    : copyFormat === 'json'
                      ? 'JSON kopyala'
                      : 'Raporu kopyala'}
              </button>
            </div>
          </>
        )}
      </div>
    </footer>
  );
}
