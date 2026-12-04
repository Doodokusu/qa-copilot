import { Camera, Lock, Square } from 'lucide-react';
import { captureLimitMessage, screenshotIssueMessage } from '../capture-hints.js';
import type { LiveSessionSnapshot } from '../host-bridge.js';
import { useElapsed } from './LiveBadge.js';

export interface LiveSessionPanelProps {
  session: LiveSessionSnapshot;
  /** Yakalama sürüyorsa birincil düğme devre dışı kalır. */
  capturing: boolean;
  onCapture: () => void;
  onStop: () => void;
}

/**
 * Canlı kaydın "ne oluyor?" ekranı: durum, süre, izlenen sekme ve sayaçlar.
 * Tek birincil eylem "Bulgu yakala"; durdurma ikincildir.
 */
export function LiveSessionPanel({ session, capturing, onCapture, onStop }: LiveSessionPanelProps) {
  const elapsed = useElapsed(session.startedAt);
  const hint =
    captureLimitMessage(session.captureLimited) || screenshotIssueMessage(session.screenshotIssue);

  return (
    <section className="qc-live-panel" aria-label="Canlı kayıt">
      {hint && (
        <div className="qc-inline-alert" role="status">
          <span>{hint}</span>
        </div>
      )}

      <div className="qc-live-hero">
        <div className="qc-live-hero-top">
          <span className="qc-live-state">
            <span className="qc-live-dot" aria-hidden="true" />
            Kayıt açık
          </span>
          {elapsed !== null && <b className="qc-live-timer qc-tabular">{elapsed}</b>}
        </div>

        <div className="qc-live-page">
          <strong>{session.tabTitle || 'Aktif Sekme'}</strong>
          {session.tabUrl && (
            <code className="qc-live-url" title={session.tabUrl}>
              {session.tabUrl}
            </code>
          )}
        </div>

        <ul className="qc-live-stats" aria-label="Kayıt sayaçları">
          <li>
            <b className="qc-tabular">{session.stepsCount}</b>
            <span>adım</span>
          </li>
          <li className={session.errorsCount > 0 ? 'has-error' : ''}>
            <b className="qc-tabular">{session.errorsCount}</b>
            <span>hata</span>
          </li>
          <li>
            <b className="qc-tabular">{session.noiseFilteredCount}</b>
            <span>elenen</span>
          </li>
        </ul>
      </div>

      <div className="qc-live-actions">
        <button
          type="button"
          className="qc-btn qc-btn-primary qc-btn-lg"
          disabled={capturing}
          onClick={onCapture}
        >
          <Camera size={17} aria-hidden="true" />
          <span>{capturing ? 'Yakalanıyor...' : 'Bulgu yakala'}</span>
          {!capturing && <kbd className="qc-kbd">Alt+Shift+B</kbd>}
        </button>
        <button
          type="button"
          className="qc-btn qc-btn-lg qc-btn-stop"
          aria-label="Kaydı Durdur"
          onClick={onStop}
        >
          <Square size={13} fill="currentColor" aria-hidden="true" />
          <span>Durdur</span>
        </button>
      </div>

      <p className="qc-live-note">
        <Lock size={14} aria-hidden="true" />
        <span>Şifre, kart ve kod alanlarının değeri hiç okunmaz.</span>
      </p>
    </section>
  );
}
