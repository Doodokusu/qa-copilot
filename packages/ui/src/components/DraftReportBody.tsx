import { AlertCircle, CheckCircle2, Copy } from 'lucide-react';
import {
  formatFindingJson,
  formatPlainText,
  formatStandardMarkdown,
  type BugDraft,
} from '@qa-copilot/jira-kit';
import type { DraftViewMode } from '../flow-types.js';
import type { FieldSource } from '../field-state.js';
import { FieldMeta } from './FieldMeta.js';

export interface DraftReportBodyProps {
  draft: BugDraft;
  /** Testçinin düzenlediği (maskelenmemiş) metin; rapor `draft`taki maskeli değeri kullanır. */
  expectedInput: string;
  actualInput: string;
  onChangeExpected: (value: string) => void;
  onChangeActual: (value: string) => void;
  /** Alan durumları: kaynak, yazılan değerden maskelenecek veri sayısı ve otomatik/öneri metne dönüş. */
  expectedMeta: { source: FieldSource; maskedCount: number; onReset: () => void };
  actualMeta: { source: FieldSource; maskedCount: number; onReset: () => void };
  baselineIsAi: boolean;
  draftView: DraftViewMode;
  showTechJson: boolean;
  onToggleTechJson: () => void;
  onCopySnippet: (text: string, successMessage: string) => void;
}

/** Adım 3 rapor gövdesi: Önizleme görünümü ya da Markdown / Düz Metin / JSON kod bloğu. */
export function DraftReportBody({
  draft,
  expectedInput,
  actualInput,
  onChangeExpected,
  onChangeActual,
  expectedMeta,
  actualMeta,
  baselineIsAi,
  draftView,
  showTechJson,
  onToggleTechJson,
  onCopySnippet,
}: DraftReportBodyProps) {
  return draftView === 'preview' ? (
      <div className="qc-stack qc-gap-14">
        {/* Bulgu türü hemen üstteki seçimde yazıyor; önizleme yalnız ortamı ve maskeleme sayısını tekrarlar */}
        <p className="qc-report-env">
          <span className="qc-pill is-safe">{draft.redactionsApplied} veri maskelendi</span> {draft.environmentSummary}
        </p>

        <div>
          <h2 className="qc-h3">Yeniden Üretme Adımları</h2>
          <ol className="qc-steps-ol">
            {draft.stepsToReproduce.map((s, idx) => (
              <li key={idx}>{s}</li>
            ))}
          </ol>
        </div>

        <div className="qc-two-col">
          <div className="qc-subbox">
            <div className="qc-field-head">
              <h2 className="qc-h3 qc-h3-icon">
                {/* Simge etiketin DIŞINDA: başlığın flex aralığı simge ile metin arasına girsin (e2e ölçer) */}
                <CheckCircle2 size={14} strokeWidth={1.8} aria-hidden="true" />
                <label htmlFor="draft-expected">Beklenen</label>
              </h2>
              <FieldMeta
                id="draft-expected-meta"
                label="Beklenen"
                baselineIsAi={baselineIsAi}
                length={expectedInput.length}
                max={2000}
                {...expectedMeta}
              />
            </div>
            <textarea
              id="draft-expected"
              className="qc-textarea"
              value={expectedInput}
              maxLength={2000}
              aria-describedby="draft-expected-meta"
              onChange={(e) => onChangeExpected(e.target.value)}
            />
          </div>
          <div className="qc-subbox">
            <div className="qc-field-head">
              <h2 className="qc-h3 qc-h3-icon">
                {/* Simge etiketin DIŞINDA: başlığın flex aralığı simge ile metin arasına girsin (e2e ölçer) */}
                <AlertCircle size={14} strokeWidth={1.8} aria-hidden="true" />
                <label htmlFor="draft-actual">Gerçekleşen</label>
              </h2>
              <FieldMeta
                id="draft-actual-meta"
                label="Gerçekleşen"
                baselineIsAi={baselineIsAi}
                length={actualInput.length}
                max={2000}
                {...actualMeta}
              />
            </div>
            <textarea
              id="draft-actual"
              className="qc-textarea"
              value={actualInput}
              maxLength={2000}
              aria-describedby="draft-actual-meta"
              onChange={(e) => onChangeActual(e.target.value)}
            />
          </div>
        </div>

        <div>
          <h2 className="qc-h3">Ön Değerlendirme</h2>
          <div style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-secondary)' }}>{draft.triageReasoning}</div>
        </div>

        {draft.missingInformation.length > 0 && (
          <div className="qc-subbox">
            <h2 className="qc-h3">Doğrulanması Önerilen Noktalar</h2>
            <ul style={{ margin: 0, paddingLeft: 16, fontSize: 'var(--fs-sm)', color: 'var(--text-secondary)' }}>
              {draft.missingInformation.map((m, i) => (
                <li key={i}>{m}</li>
              ))}
            </ul>
          </div>
        )}

        {draft.technicalEvidenceJson && (
          <div className="qc-tech-evidence">
            <div className="qc-tech-evidence-head">
              <button
                type="button"
                className="qc-link-btn"
                aria-expanded={showTechJson}
                onClick={() => onToggleTechJson()}
              >
                {showTechJson
                  ? 'Teknik kanıt özetini gizle'
                  : 'Teknik kanıt özeti (JSON)'}
              </button>
              {showTechJson && (
                <button
                  type="button"
                  className="qc-btn qc-btn-sm"
                  onClick={() =>
                    onCopySnippet(
                      draft.technicalEvidenceJson!,
                      'Teknik kanıt JSON kopyalandı',
                    )
                  }
                >
                  <Copy size={13} aria-hidden="true" /> Kopyala
                </button>
              )}
            </div>
            {showTechJson && (
              <pre className="qc-code qc-code-compact" tabIndex={0}>
                {draft.technicalEvidenceJson}
              </pre>
            )}
          </div>
        )}
      </div>
  ) : (
      <pre className="qc-code" tabIndex={0}>
        {draftView === 'plain'
          ? formatPlainText(draft)
          : draftView === 'json'
            ? formatFindingJson(draft)
            : formatStandardMarkdown(draft)}
      </pre>
  );
}
