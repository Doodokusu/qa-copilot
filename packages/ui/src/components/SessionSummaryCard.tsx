import { useEffect, useRef, useState } from 'react';
import { Check, Copy, Sparkles, X } from 'lucide-react';
import { FINDING_REVIEW_CHARTER_MAX } from '@qa-copilot/core';
import { LLM_KEY_REQUIRED_CODE, type SessionReport } from '@qa-copilot/llm-adapters';
import { StateView } from './StateView.js';
import { UsageMeta } from './UsageMeta.js';
import type { UsageLine } from '../usage-line.js';
import { useSwapFocus } from '../hooks/useSwapFocus.js';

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
  onGenerate: (
    charterTitle: string,
    signal: AbortSignal,
  ) => Promise<{ report: SessionReport; usedFallback: boolean; fallbackMessage?: string; usage?: UsageLine }>;
  onCopyMarkdown: (markdown: string) => Promise<boolean>;
  /** Ortak "Kanıt ve zaman çizgisi" kartının içinde gömülü çizilir (ayrı .qc-card çerçevesi yok). */
  embedded?: boolean | undefined;
  /** Sağlayıcı için doğrulanmış oturum anahtarı yoksa üretim yerine Ayarlar bağlantısı gösterilir. */
  needsKey?: boolean | undefined;
  onOpenSettings?: (() => void) | undefined;
  onKeyRequired?: (() => void) | undefined;
  /** Ayarlar bağlantısı sonrasında dönüşte açık kalma durumu ve yazılmış oturum başlığını korumak için. */
  open?: boolean | undefined;
  onOpenChange?: ((open: boolean) => void) | undefined;
  charterTitle?: string | undefined;
  onCharterTitleChange?: ((value: string) => void) | undefined;
}

/**
 * Adım 3 altında varsayılan kapalı duran Keşif Oturumu Özeti (SessionReport) kartı.
 * Ana kopyalama aksiyonunu bölmeden charter bazlı kapsam, risk ve kenar durumu özeti üretir.
 */
export function SessionSummaryCard({
  defaultCharter,
  onGenerate,
  onCopyMarkdown,
  embedded = false,
  needsKey = false,
  onOpenSettings,
  onKeyRequired,
  open: controlledOpen,
  onOpenChange,
  charterTitle: controlledCharter,
  onCharterTitleChange,
}: SessionSummaryCardProps) {
  const [localOpen, setLocalOpen] = useState(false);
  const open = controlledOpen ?? localOpen;
  const setOpen = (next: boolean) => {
    if (onOpenChange) onOpenChange(next);
    else setLocalOpen(next);
  };
  const [localCharter, setLocalCharter] = useState(defaultCharter);
  const charterTitle = controlledCharter ?? localCharter;
  const setCharterTitle = (next: string) => {
    if (onCharterTitleChange) onCharterTitleChange(next);
    else setLocalCharter(next);
  };
  const [loading, setLoading] = useState(false);
  const [report, setReport] = useState<SessionReport | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [usage, setUsage] = useState<UsageLine | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const prevDefaultCharter = useRef(defaultCharter);
  const { startRef, cancelRef, arm } = useSwapFocus(loading);

  useEffect(() => {
    if (prevDefaultCharter.current !== defaultCharter) {
      prevDefaultCharter.current = defaultCharter;
      if (controlledCharter === undefined) setLocalCharter(defaultCharter);
      setReport(null);
      setNotice(null);
      setError(null);
    }
  }, [defaultCharter, controlledCharter]);

  useEffect(() => {
    if (!needsKey) setError(null);
  }, [needsKey]);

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
    setUsage(null);
    try {
      const title = charterTitle.trim() || defaultCharter || 'Keşif testi oturumu';
      const res = await onGenerate(title, ctrl.signal);
      if (ctrl.signal.aborted) return;
      setReport(res.report);
      setUsage(res.usage ?? null);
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
        if (err && typeof err === 'object' && 'code' in err && err.code === LLM_KEY_REQUIRED_CODE) {
          onKeyRequired?.();
        }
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
    <div className={`${embedded ? 'qc-evidence-sub' : 'qc-card'} qc-card-pad qc-stack`} style={{ gap: 12 }}>
      <div className="qc-handoff-row">
        <div className="qc-minw-0">
          {/* Ortak "Kanıt ve zaman çizgisi" kartında diğer alt bölümler gibi h3 (başlık hiyerarşisi kesintisiz) */}
          {embedded ? (
            <h3 className="qc-row-title qc-m-0">Keşif oturumu özeti</h3>
          ) : (
            <div className="qc-row-title">Keşif oturumu özeti</div>
          )}
          <div className="qc-row-meta">
            Kapsanan alanları, riskleri ve önerilen kenar durumlarını özetle.
          </div>
        </div>
        <button
          type="button"
          className="qc-btn qc-btn-sm"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          {open ? 'Gizle' : 'Oturum özeti'}
        </button>
      </div>

      {open && (
        <div className="qc-stack" style={{ gap: 10 }}>
          <div>
            <label className="qc-label" htmlFor="session-charter-title">
              Oturum hedefi
            </label>
            <input
              id="session-charter-title"
              className="qc-input"
              value={charterTitle}
              maxLength={FINDING_REVIEW_CHARTER_MAX}
              onChange={(e) => setCharterTitle(e.target.value)}
              placeholder="Ör. Sepet kupon ve ödeme akışı keşif testi"
            />
          </div>

          {/* Sağlayıcı adı akışta yazmaz: teknik yapılandırma Ayarlar'dadır */}
          {/* Beklerken bu satır yerini durum satırına bırakır; İptal orada, durumun sonunda durur */}
          {!loading && (
            <div className="qc-wrap-row">
              {needsKey && onOpenSettings ? (
                <button type="button" className="qc-link-btn" onClick={() => onOpenSettings()}>
                  Ayarlar&apos;dan API anahtarı gir
                </button>
              ) : (
                <button
                  ref={startRef}
                  type="button"
                  className="qc-btn qc-btn-sm"
                  onClick={() => {
                    arm();
                    void handleRun();
                  }}
                >
                  <Sparkles size={13} aria-hidden="true" /> Özet oluştur
                </button>
              )}
              {report && (
                <button type="button" className="qc-btn qc-btn-sm" onClick={() => void handleCopy()}>
                  {copied ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}{' '}
                  {copied ? 'Kopyalandı' : 'Özeti kopyala'}
                </button>
              )}
            </div>
          )}

          {loading && (
            <div className="qc-wrap-row qc-ai-waiting">
              <StateView
                variant="loading"
                title="Oturum özeti hazırlanıyor"
                description="Maskelenmiş kanıtlardan kapsam, riskler ve kenar durumları çıkarılıyor."
              />
              {/* Canlı bölgenin dışında: durum güncellenirken düğme metni duyurulmaz */}
              <button ref={cancelRef} type="button" className="qc-btn qc-btn-sm qc-btn-ghost" onClick={handleCancel}>
                <X size={13} aria-hidden="true" /> İptal
              </button>
            </div>
          )}

          {notice && (
            <div className="qc-row-meta" role="status">
              {notice}
            </div>
          )}
          {usage && !loading && <UsageMeta usage={usage} />}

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
