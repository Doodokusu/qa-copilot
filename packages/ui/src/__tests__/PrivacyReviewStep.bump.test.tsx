// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { redactEvidenceBundle } from '@qa-copilot/redaction';
import type { EvidenceFile } from '@qa-copilot/core';
import { PrivacyReviewStep, type PrivacyReviewStepProps } from '../components/PrivacyReviewStep.js';
import { createSampleEvidenceBundle } from '../sample-data.js';

afterEach(cleanup);

function props(blurred: number): PrivacyReviewStepProps {
  const bundle = createSampleEvidenceBundle('data:image/png;base64,AAAA');
  const { sanitized, report } = redactEvidenceBundle(bundle, {});
  const shots = bundle.files.filter((f) => f.kind === 'screenshot') as EvidenceFile[];
  return {
    report,
    maskedBundle: sanitized,
    totalRedactions: report.totalRedactions,
    screenshotFiles: shots.map((f) => ({ ...f, blurredAreasCount: blurred })),
    screenshotSelected: true,
    totalBlurredAreas: blurred,
    redactionCategoryFilter: null,
    onCategoryFilterChange: vi.fn(),
    onBlurTarget: vi.fn(),
  };
}

const sentence = (re: RegExp) => screen.getByText((_, el) => el?.tagName === 'DIV' && re.test(el.textContent ?? ''));

describe('Kontrol Et: gizlenen alan sayısı değişince yerine oturur', () => {
  it('görselde alan gizlenince sayı bir kez oynar; cümle bütün okunur', () => {
    const { rerender } = render(<PrivacyReviewStep {...props(0)} />);
    expect(screen.getByText('Görselde gizlenen alan yok.')).toBeInTheDocument();
    expect(document.querySelectorAll('.qc-bump')).toHaveLength(0);

    rerender(<PrivacyReviewStep {...props(2)} />);
    const line = sentence(/^Görselde 2 alan kalıcı olarak gizlendi\.$/);
    expect(line.querySelector('.qc-bump')).toHaveTextContent('2');

    rerender(<PrivacyReviewStep {...props(3)} />);
    expect(sentence(/^Görselde 3 alan kalıcı olarak gizlendi\.$/).querySelector('.qc-bump')).toHaveTextContent('3');
  });

  it('adıma zaten gizlenmiş alanla girilince sayı oynamaz (olay yok)', () => {
    render(<PrivacyReviewStep {...props(2)} />);
    expect(sentence(/^Görselde 2 alan kalıcı olarak gizlendi\.$/).querySelector('.qc-bump')).toBeNull();
  });

  it('maskelenen veri sayısı cümlenin içinde sayı olarak durur; ilk görünüşte oynamaz', () => {
    const p = props(0);
    render(<PrivacyReviewStep {...p} />);
    const summary = screen.getByText((_, el) =>
      el?.tagName === 'SPAN' && el.textContent === `${p.totalRedactions} hassas veri yerelde güvenli etiketlere çevrildi.`,
    );
    expect(summary.querySelector('b')).toHaveTextContent(String(p.totalRedactions));
    expect(summary.querySelector('.qc-bump')).toBeNull();
  });
});
