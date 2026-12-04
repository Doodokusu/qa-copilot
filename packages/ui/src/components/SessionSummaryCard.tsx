import { useEffect, useRef, useState } from 'react';
import { Check, Copy, Sparkles, X } from 'lucide-react';
import type { SessionReport } from '@qa-copilot/llm-adapters';
import { StateView } from './StateView.js';

export function formatSessionReportMarkdown(report: SessionReport): string {
  const lines: string[] = [
    `# Keşif Oturumu Özeti — ${report.charterTitle}`,
    '',
    report.summary,
    '',
    `- Yakalanan bulgu paketi: ${report.bugsCapturedCount}`,
  ];
  if (report.coveredAreas.length > 0) {
    lines.push('', '## Kapsanan Alanlar', ...report.coveredAreas.map((item) => `- ${item}`));
  }
  if (report.risksAndQuestions.length > 0) {
    lines.push(
      '',
      '## Riskler ve Açık Sorular',
      ...report.risksAndQuestions.map((item) => `- ${item}`),
    );
  }
  if (report.suggestedEdgeCases.length > 0) {
    lines.push(
      '',
      '## Önerilen Kenar Durumları',
      ...report.suggestedEdgeCases.map((item) => `- ${item}`),
    );
  }
  return lines.join('\n');
}

export interface SessionSummaryCardProps {
  defaultCharter: string;
  providerLabel: string;
  onGenerate: (
    charterTitle: string,
    signal: AbortSignal,
  ) => Promise<{ report: SessionReport; usedFallback: boolean; fallbackMessage?: string }>;
  onCopyMarkdown: (markdown: string) => Promise<boolean>;
}

/**
 * Adım 3 altında varsayılan kapalı duran Keşif Oturumu Özeti (SessionReport) kartı.
 * Ana kopyalama aksiyonunu bölmeden charter bazlı kapsam, risk ve kenar durumu özeti üretir.
 */
export function SessionSummaryCard({
  defaultCharter,
  providerLabel,
  onGenerate,
  onCopyMarkdown,
}: SessionSummaryCardProps) {
  const [open, setOpen] = useState(false);
  const [charterTitle, setCharterTitle] = useState(defaultCharter);
  const [loading, setLoading] = useState(false);
  const [report, setReport] = useState<SessionReport | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    setCharterTitle(defaultCharter);
    setReport(null);
    setNotice(null);
    setError(null);
  }, [defaultCharter]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  async function handleRun() {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setLoading(true);
    setError(null);
    setNotice(null);
    try {
      const title = charterTitle.trim() || defaultCharter || 'Keşif testi oturumu';
      const res = await onGenerate(title, ctrl.signal);
      if (ctrl.signal.aborted) return;
      setReport(res.report);
      if (res.usedFallback) {
        setNotice(
          res.fallbackMessage
            ? `${res.fallbackMessage} Yerel oturum özeti kullanıldı.`
            : 'AI yanıt vermedi; yerel oturum özeti kullanıldı.',
        );
      }
    } catch (err) {
      if (ctrl.signal.aborted || (err instanceof Error && err.name === 'AbortError')) {
        setNotice('Oturum özeti isteği iptal edildi.');
      } else {
        setError(err instanceof Error ? err.message : 'Oturum özeti oluşturulamadı.');
      }
    } finally {
      if (abortRef.current === ctrl) abortRef.current = null;
      setLoading(false);
    }
  }

  function handleCancel() {
    abortRef.current?.abort();
  }

  async function handleCopy() {
    if (!report) return;
    const ok = await onCopyMarkdown(formatSessionReportMarkdown(report));
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    }
  }

  return (
    <div className="qc-card qc-card-pad qc-stack" style={{ gap: 12 }}>
      <div className="qc-handoff-row">
        <div style={{ minWidth: 0 }}>
          <div className="qc-row-title">Keşif oturumu özeti</div>
          <div className="qc-row-meta">
            Kapsanan alanları, riskleri ve önerilen kenar durumlarını özetle.
          </div>
        </div>
        <button
          type="button"
          className="qc-btn qc-btn-sm"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
        >
          {open ? 'Gizle' : 'Oturum Özeti'}
        </button>
      </div>

      {open && (
        <div className="qc-stack" style={{ gap: 10 }}>
          <div>
            <label className="qc-label" htmlFor="session-charter-title">
              Oturum hedefi (charter)
            </label>
            <input
              id="session-charter-title"
              className="qc-input"
              value={charterTitle}
              onChange={(e) => setCharterTitle(e.target.value)}
              placeholder="Ör. Sepet kupon ve ödeme akışı keşif testi"
            />
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <span className="qc-row-meta" style={{ marginTop: 0 }}>
              Sağlayıcı: {providerLabel}
            </span>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {loading ? (
                <button type="button" className="qc-btn qc-btn-sm qc-btn-ghost" onClick={handleCancel}>
                  <X size={13} aria-hidden="true" /> İptal
                </button>
              ) : (
                <button type="button" className="qc-btn qc-btn-sm" onClick={() => void handleRun()}>
                  <Sparkles size={13} aria-hidden="true" /> Özet Oluştur
                </button>
              )}
              {report && !loading && (
                <button type="button" className="qc-btn qc-btn-sm" onClick={() => void handleCopy()}>
                  {copied ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}{' '}
                  {copied ? 'Kopyalandı' : 'Özeti Kopyala'}
                </button>
              )}
            </div>
          </div>

          {loading && (
            <StateView
              variant="loading"
              title="Oturum özeti hazırlanıyor"
              description="Maskelenmiş kanıtlardan kapsam, riskler ve kenar durumları çıkarılıyor."
            />
          )}

          {notice && (
            <div className="qc-row-meta" role="status">
              {notice}
            </div>
          )}

          {error && (
            <div className="qc-inline-alert is-danger" role="alert">
              <span>{error}</span>
            </div>
          )}

          {report && !loading && (
            <div className="qc-stack" style={{ gap: 10 }}>
              <p style={{ margin: 0, fontSize: 'var(--fs-sm)', color: 'var(--text-primary)' }}>
                {report.summary}
              </p>

              {report.coveredAreas.length > 0 && (
                <div className="qc-subbox">
                  <h3 className="qc-h3">Kapsanan alanlar</h3>
                  <ul style={{ margin: 0, paddingLeft: 16, fontSize: 'var(--fs-sm)', color: 'var(--text-secondary)' }}>
                    {report.coveredAreas.map((item, idx) => (
                      <li key={idx}>{item}</li>
                    ))}
                  </ul>
                </div>
              )}

              {report.risksAndQuestions.length > 0 && (
                <div className="qc-subbox">
                  <h3 className="qc-h3">Riskler ve açık sorular</h3>
                  <ul style={{ margin: 0, paddingLeft: 16, fontSize: 'var(--fs-sm)', color: 'var(--text-secondary)' }}>
                    {report.risksAndQuestions.map((item, idx) => (
                      <li key={idx}>{item}</li>
                    ))}
                  </ul>
                </div>
              )}

              {report.suggestedEdgeCases.length > 0 && (
                <div className="qc-subbox">
                  <h3 className="qc-h3">Önerilen kenar durumları</h3>
                  <ul style={{ margin: 0, paddingLeft: 16, fontSize: 'var(--fs-sm)', color: 'var(--text-secondary)' }}>
                    {report.suggestedEdgeCases.map((item, idx) => (
                      <li key={idx}>{item}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
