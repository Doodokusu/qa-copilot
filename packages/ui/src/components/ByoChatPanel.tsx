import { Check, Copy } from 'lucide-react';

export interface ByoChatPanelProps {
  copied: boolean;
  showImport: boolean;
  onToggleImport: () => void;
  jsonInput: string;
  onJsonChange: (value: string) => void;
  onCopyPrompt: () => void;
  onApply: () => void;
  hasExternalDraft: boolean;
  onRevertToLocal: () => void;
  error?: string | null;
}

/** "Kendi AI Sohbetim" modu: maskelenmiş istemi kopyala, sohbetten dönen JSON yanıtını taslağa uygula. */
export function ByoChatPanel({
  copied,
  showImport,
  onToggleImport,
  jsonInput,
  onJsonChange,
  onCopyPrompt,
  onApply,
  hasExternalDraft,
  onRevertToLocal,
  error,
}: ByoChatPanelProps) {
  return (
    <div style={{ paddingTop: 10, borderTop: '1px solid var(--border-subtle)', display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-secondary)' }}>
          ChatGPT / Claude / Copilot sohbetinde iyileştir
        </span>
        <div className="qc-wrap-row">
          <button type="button" className="qc-btn qc-btn-sm" onClick={onCopyPrompt}>
            {copied ? <Check size={13} /> : <Copy size={13} />}{' '}
            {copied ? 'Kopyalandı' : 'İstem kopyala'}
          </button>
          <button
            type="button"
            className="qc-btn qc-btn-sm qc-btn-ghost"
            aria-expanded={showImport}
            onClick={onToggleImport}
          >
            {showImport ? 'Kapat' : 'Yanıtı yapıştır'}
          </button>
          {hasExternalDraft && (
            <button type="button" className="qc-link-btn" onClick={onRevertToLocal}>
              Yerel taslağa dön
            </button>
          )}
        </div>
      </div>
      {showImport && (
        <div className="qc-stack" style={{ gap: 8 }}>
          <textarea
            className="qc-textarea qc-mono"
            aria-label="AI JSON yanıtı"
            placeholder='Sohbetin yanıtını buraya yapıştır…'
            value={jsonInput}
            onChange={(e) => onJsonChange(e.target.value)}
          />
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            {/* İkincil: ekrandaki tek birincil eylem alt çubuktaki "Raporu kopyala"dır (tek odak) */}
            <button
              type="button"
              className="qc-btn qc-btn-sm"
              disabled={jsonInput.trim().length === 0}
              onClick={onApply}
            >
              Taslağa uygula
            </button>
          </div>
        </div>
      )}
      {error && <div className="qc-inline-alert is-danger" role="alert">{error}</div>}
    </div>
  );
}
