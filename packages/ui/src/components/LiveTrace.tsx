import { useEffect, useRef, useState } from 'react';
import { TRACE_MAX_TICKS, traceTicksBetween, type TraceCounters, type TraceTickKind } from '../trace-ticks.js';

export interface LiveTraceProps extends TraceCounters {
  /** Oturum kimliği yerine başlangıç zamanı: değişirse yeni oturumdur ve şerit temizlenir. */
  startedAt: string | undefined;
}

interface Tick {
  id: number;
  kind: TraceTickKind;
}

/**
 * İz şeridi: kayıt başladığında "canlanan" sabit yükseklikli çizgi. Her yeni olay sağdan bir tık olarak girer.
 * - Açılışta boştur; panel açıldığında var olan sayaçlar geriye dönük tık üretmez (yalnızca bu panelin gördükleri).
 * - `aria-hidden`: bilgi zaten sayaçlarda; olay başına anons yoktur.
 */
export function LiveTrace({ stepsCount, errorsCount, noiseFilteredCount, startedAt }: LiveTraceProps) {
  const prev = useRef<TraceCounters>({ stepsCount, errorsCount, noiseFilteredCount });
  const prevStart = useRef(startedAt);
  const seq = useRef(0);
  const [ticks, setTicks] = useState<Tick[]>([]);

  useEffect(() => {
    const next = { stepsCount, errorsCount, noiseFilteredCount };
    if (startedAt !== prevStart.current) {
      prevStart.current = startedAt;
      prev.current = next;
      setTicks([]);
      return;
    }
    const kinds = traceTicksBetween(prev.current, next);
    prev.current = next;
    if (kinds.length === 0) return;
    setTicks((list) => [...list, ...kinds.map((kind) => ({ id: ++seq.current, kind }))].slice(-TRACE_MAX_TICKS));
  }, [stepsCount, errorsCount, noiseFilteredCount, startedAt]);

  return (
    <div className="qc-trace" aria-hidden="true">
      {ticks.map((t) => (
        <i key={t.id} className={`qc-trace-tick is-${t.kind}`} />
      ))}
    </div>
  );
}

/**
 * Sayaç rakamı: değer değiştiğinde öğe yenilenir ve CSS animasyonu bir kez oynar (ilk render'da oynamaz).
 */
export function BumpValue({ value }: { value: number }) {
  const prev = useRef(value);
  const [bumps, setBumps] = useState(0);
  useEffect(() => {
    if (prev.current === value) return;
    prev.current = value;
    setBumps((n) => n + 1);
  }, [value]);
  return (
    <b key={bumps} className={bumps > 0 ? 'qc-tabular qc-bump' : 'qc-tabular'}>
      {value}
    </b>
  );
}
