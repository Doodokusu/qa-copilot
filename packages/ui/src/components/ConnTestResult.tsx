import { CheckCircle2 } from 'lucide-react';

/** Bağlantı testinin dört durumu: boşta, sürüyor, başarılı, başarısız. */
export type ConnTestState =
  | { kind: 'idle' }
  | { kind: 'testing' }
  | { kind: 'ok'; message: string }
  | { kind: 'fail'; message: string };

export const CONN_IDLE: ConnTestState = { kind: 'idle' };

/**
 * Jira ve AI bağlantı testinin ortak sonuç satırı: düğmenin hemen altında, kalıcı (kaybolan bildirim değil).
 * Başarı "güvenli" görünümde ve simgeli (yalnızca renkle anlatılmaz), hata satır içi uyarıdır.
 */
export function ConnTestResult({ state }: { state: ConnTestState }) {
  if (state.kind === 'testing') {
    return (
      <div className="qc-wrap-row qc-row-meta qc-mt-0" role="status">
        <span className="qc-spin" aria-hidden="true" />
        Bağlantı test ediliyor…
      </div>
    );
  }
  if (state.kind === 'ok') {
    return (
      <div className="qc-safe-summary" role="status">
        <CheckCircle2 size={16} aria-hidden="true" />
        <span>{state.message}</span>
      </div>
    );
  }
  if (state.kind === 'fail') {
    return (
      <div className="qc-inline-alert is-danger" role="alert">
        <span>{state.message}</span>
      </div>
    );
  }
  return null;
}
