import { ArrowLeft, ArrowRight, Check, Copy, Download } from 'lucide-react';
import type { DraftViewMode, FlowStep } from '../flow-types.js';

export interface FlowFooterProps {
  step: FlowStep;
  selectedCount: number;
  copiedDraft: boolean;
  draftView: DraftViewMode;
  onStepChange: (step: FlowStep) => void;
  onDownloadZip: () => void;
  onCopyDraft: () => void;
}

/** Yapışkan alt çubuk: her adımda en fazla 1 birincil + 1 ikincil aksiyon. */
export function FlowFooter({
  step,
  selectedCount,
  copiedDraft,
  draftView,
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
                Bulgu Kaydını Hazırla <ArrowRight size={14} />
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
                <Download size={14} /> .zip İndir
              </button>
              <button type="button" className="qc-btn qc-btn-primary" onClick={onCopyDraft}>
                {copiedDraft ? <Check size={14} className="qc-pop" /> : <Copy size={14} />}{' '}
                {copiedDraft
                  ? 'Kopyalandı'
                  : draftView === 'plain'
                    ? 'Metin Kopyala'
                    : draftView === 'json'
                      ? 'JSON Kopyala'
                      : 'Raporu Kopyala'}
              </button>
            </div>
          </>
        )}
      </div>
    </footer>
  );
}
