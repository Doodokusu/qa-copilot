import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { LLM_KEY_REQUIRED_CODE, type SessionReport } from '@qa-copilot/llm-adapters';
import type { UsageLine } from '../usage-line.js';

export type GenerateSessionSummary = (
  charterTitle: string,
  signal: AbortSignal,
) => Promise<{ report: SessionReport; usedFallback: boolean; fallbackMessage?: string; usage?: UsageLine }>;

interface SummaryRequestState {
  loading: boolean;
  report: SessionReport | null;
  notice: string | null;
  usage: UsageLine | null;
  error: string | null;
}

const EMPTY: SummaryRequestState = { loading: false, report: null, notice: null, usage: null, error: null };

export function useSessionSummary({ onGenerate, onKeyRequired, needsKey, scope }: {
  onGenerate: GenerateSessionSummary;
  onKeyRequired?: (() => void) | undefined;
  needsKey?: boolean | undefined;
  /** Görünümden bağımsız kanıt kapsamı. Eski kapsamın yanıtı yeni pakete uygulanmaz. */
  scope?: object | undefined;
}) {
  const [state, setState] = useState(EMPTY);
  const abortRef = useRef<AbortController | null>(null);

  useLayoutEffect(() => {
    setState(EMPTY);
    return () => {
      abortRef.current?.abort();
      abortRef.current = null;
    };
  }, [scope]);

  useEffect(() => {
    if (!needsKey) setState((current) => current.error ? { ...current, error: null } : current);
  }, [needsKey]);

  async function run(charterTitle: string) {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setState((current) => ({ ...current, loading: true, error: null, notice: null }));
    try {
      const res = await onGenerate(charterTitle, ctrl.signal);
      if (abortRef.current !== ctrl) return;
      setState({
        loading: false,
        report: res.report,
        usage: res.usage ?? null,
        notice: res.usedFallback
          ? `${res.fallbackMessage || 'AI yanıt vermedi.'} Yerel oturum özeti kullanıldı.`
          : null,
        error: null,
      });
    } catch (err) {
      if (abortRef.current !== ctrl) return;
      if (err instanceof Error && err.name === 'AbortError') {
        setState((current) => ({ ...current, loading: false, notice: 'Oturum özeti isteği iptal edildi.' }));
      } else {
        if (err && typeof err === 'object' && 'code' in err && err.code === LLM_KEY_REQUIRED_CODE) onKeyRequired?.();
        setState((current) => ({
          ...current,
          loading: false,
          error: err instanceof Error ? err.message : 'Oturum özeti oluşturulamadı.',
        }));
      }
    } finally {
      if (abortRef.current === ctrl) abortRef.current = null;
    }
  }

  function cancel() {
    if (!abortRef.current) return;
    abortRef.current.abort();
    abortRef.current = null;
    setState((current) => ({ ...current, loading: false, notice: 'Oturum özeti isteği iptal edildi.' }));
  }

  return { ...state, run, cancel };
}
