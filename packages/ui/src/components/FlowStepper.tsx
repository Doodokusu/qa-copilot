import { Check } from 'lucide-react';
import type { FlowStep } from '../flow-types.js';
import type { PrivacyReviewState } from '../review-scope.js';

export interface FlowStepperProps {
  step: FlowStep;
  onStepChange: (step: FlowStep) => void;
  /** Gizlilik kontrolü (Adım 2) durumu: konumdan bağımsızdır; atlanan adım tamamlanmış görünmez. */
  privacyReview: PrivacyReviewState;
}

/**
 * Sakin 3 adımlı ilerleme çubuğu (semantik <ol> listesi, Dalga 4.8).
 * Konum (`aria-current`) ile tamamlanma ayrıdır: "Yakala" paket varsa, "Kontrol Et" yalnızca adım gerçekten
 * görülüp ilerlenmişse tamamlanır; doğrudan Adım 3'e atlanınca ya da kapsam değişince tamamlanmış görünmez.
 */
export function FlowStepper({ step, onStepChange, privacyReview }: FlowStepperProps) {
  return (
    <nav className="qc-stepper" aria-label="Bulgu kaydı adımları">
      <ol className="qc-stepper-inner">
        {(
          [
            [1, 'Yakala'],
            [2, 'Kontrol Et'],
            [3, 'Bulgu Kaydı'],
          ] as const
        ).map(([num, label], idx) => {
          const done = num === 1 ? step > 1 || privacyReview === 'done' : num === 2 && privacyReview === 'done';
          // Kontrol geçilmiş/atlanmış ya da kapsam değişmiş ama tamamlanmış değil: renk yanında "!" simgesiyle işaretlenir
          const attention =
            num === 2 && !done && ((step === 3 && privacyReview === 'pending') || (step !== 2 && privacyReview === 'stale'));
          const note =
            done
              ? 'tamamlandı'
              : num === 2 && step !== 2 && privacyReview === 'stale'
                ? 'kapsam değişti, yeniden kontrol gerekli'
                : num === 2 && step === 3 && privacyReview === 'pending'
                  ? 'henüz kontrol edilmedi'
                  : null;
          return (
            <li key={num} className={`qc-stepper-li ${done ? 'is-done' : ''} ${attention ? 'is-attention' : ''}`}>
              {idx > 0 && (
                <span className="qc-step-sep" aria-hidden="true">
                  /
                </span>
              )}
              <button
                type="button"
                className={`qc-step-item ${done ? 'is-done' : ''}`}
                aria-current={step === num ? 'step' : undefined}
                onClick={() => onStepChange(num)}
              >
                <span className="qc-step-num" aria-hidden="true">
                  {done ? <Check size={11} /> : attention ? '!' : num}
                </span>
                <span>{label}</span>
                {note && <span className="qc-sr-only"> ({note})</span>}
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
