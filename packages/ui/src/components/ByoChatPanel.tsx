import { Check, Copy } from 'lucide-react';

export interface ByoChatPanelProps {
  copied: boolean;
  showImport: boolean;
  onToggleImport: () => void;
  jsonInput: string;
  onJsonChange: (value: string) => void;
  onCopyPrompt: () => void;
  onApply: () => void;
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
}: ByoChatPanelProps) {
  return (
    <div style={{ paddingTop: 10, borderTop: '1px solid var(--border-subtle)', display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-secondary)' }}>
          ChatGPT / Claude / Copilot sohbetinde iyileştir
        </span>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <button type="button" className="qc-btn qc-btn-sm" onClick={onCopyPrompt}>
            {copied ? <Check size={13} /> : <Copy size={13} />}{' '}
            {copied ? 'Kopyalandı' : 'İstem Kopyala'}
          </button>
          <button
            type="button"
            className="qc-btn qc-btn-sm qc-btn-ghost"
            onClick={onToggleImport}
          >
            {showImport ? 'Kapat' : 'JSON Yanıt Yapıştır'}
          </button>
        </div>
      </div>
      {showImport && (
        <div className="qc-stack" style={{ gap: 8 }}>
          <textarea
            className="qc-textarea qc-mono"
            aria-label="AI JSON yanıtı"
            placeholder='Sohbetten dönen JSON çıktısını buraya yapıştır...'
            value={jsonInput}
            onChange={(e) => onJsonChange(e.target.value)}
          />
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button
              type="button"
              className="qc-btn qc-btn-sm qc-btn-primary"
              onClick={onApply}
            >
              Taslağa Uygula
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
