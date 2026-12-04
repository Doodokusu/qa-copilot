import { Check } from 'lucide-react';
import type { FlowStep } from '../flow-types.js';

export interface FlowStepperProps {
  step: FlowStep;
  onStepChange: (step: FlowStep) => void;
}

/** Sakin 3 adımlı ilerleme çubuğu (semantik <ol> listesi, Dalga 4.8). */
export function FlowStepper({ step, onStepChange }: FlowStepperProps) {
  return (
    <nav className="qc-stepper" aria-label="Bulgu kaydı adımları">
      <ol className="qc-stepper-inner">
        {(
          [
            [1, 'Yakala'],
            [2, 'Kontrol Et'],
            [3, 'Bulgu Kaydı'],
          ] as const
        ).map(([num, label], idx) => (
          <li key={num} className={`qc-stepper-li ${num < step ? 'is-done' : ''}`}>
            {idx > 0 && (
              <span className="qc-step-sep" aria-hidden="true">
                /
              </span>
            )}
            <button
              type="button"
              className={`qc-step-item ${num < step ? 'is-done' : ''}`}
              aria-current={step === num ? 'step' : undefined}
              onClick={() => onStepChange(num)}
            >
              <span className="qc-step-num" aria-hidden="true">
                {num < step ? <Check size={11} /> : num}
              </span>
              <span>{label}</span>
              {num < step && <span className="qc-sr-only"> (tamamlandı)</span>}
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}
