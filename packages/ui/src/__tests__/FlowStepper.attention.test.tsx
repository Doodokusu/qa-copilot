// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { FlowStepper } from '../components/FlowStepper.js';
import type { FlowStep } from '../flow-types.js';
import type { PrivacyReviewState } from '../review-scope.js';

afterEach(cleanup);

function mount(step: FlowStep, privacyReview: PrivacyReviewState) {
  render(<FlowStepper step={step} privacyReview={privacyReview} onStepChange={() => undefined} />);
  const items = within(screen.getByRole('navigation', { name: 'Bulgu kaydı adımları' })).getAllByRole('listitem');
  return { second: items[1]!, secondNum: items[1]!.querySelector('.qc-step-num') as HTMLElement };
}

describe('Stepper çizgisi (Dalga C): atlanan/eskiyen kontrol yalnızca renkle değil, simgeyle de görünür', () => {
  it('Adım 2 atlanıp Adım 3\'e geçilmişse "dikkat" durumundadır ve rakam yerine ! gösterir', () => {
    const { second, secondNum } = mount(3, 'pending');
    expect(second).toHaveClass('is-attention');
    expect(secondNum).toHaveTextContent('!');
  });

  it('kapsam değişip kontrol eskidiyse (Adım 1 veya 3) dikkat durumundadır', () => {
    for (const step of [1, 3] as const) {
      const { second } = mount(step, 'stale');
      expect(second, `adım ${step}`).toHaveClass('is-attention');
      cleanup();
    }
  });

  it('kullanıcı zaten Adım 2\'deyken ya da henüz oraya gelmediyse uyarı yok (rakam 2)', () => {
    for (const [step, review] of [[2, 'pending'], [2, 'stale'], [1, 'pending']] as const) {
      const { second, secondNum } = mount(step, review);
      expect(second, `${step}/${review}`).not.toHaveClass('is-attention');
      expect(secondNum).toHaveTextContent('2');
      cleanup();
    }
  });

  it('tamamlanmış kontrol uyarı taşımaz (tik simgesi, ! yok)', () => {
    const { second, secondNum } = mount(3, 'done');
    expect(second).not.toHaveClass('is-attention');
    expect(second).toHaveClass('is-done');
    expect(secondNum).not.toHaveTextContent('!');
  });

  it('uyarı simgesi ekran okuyucuya kapalıdır; erişilebilir ad yine "henüz kontrol edilmedi" der', () => {
    const { secondNum } = mount(3, 'pending');
    expect(secondNum).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByRole('button', { name: /Kontrol Et.*henüz kontrol edilmedi/ })).toBeInTheDocument();
  });
});
