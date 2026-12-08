import { useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import {
  FINDING_LINE_MAX,
  FINDING_PRECONDITIONS_MAX,
  FINDING_STEPS_MAX,
  FindingPreconditionsSchema,
  FindingStepsSchema,
  type FindingReproductionEdits,
} from '@qa-copilot/core';
import type { BugDraft } from '@qa-copilot/jira-kit';
import { redactTextLines, type RedactionOptions } from '@qa-copilot/redaction';

interface ReproductionDialogProps {
  draft: Pick<BugDraft, 'preconditions' | 'stepsToReproduce'>;
  redactionOptions: RedactionOptions;
  onApply: (edits: FindingReproductionEdits) => void;
  onClose: () => void;
  onReset?: (() => void) | undefined;
}

function editorText(lines: string[]): string {
  return lines.map((line) => line.replace(/\r\n|\r|\n/g, ' ')).join('\n');
}

function keepTabInDialog(event: KeyboardEvent<HTMLDialogElement>) {
  if (event.key !== 'Tab') return;
  const controls = event.currentTarget.querySelectorAll<HTMLElement>('textarea, button');
  const first = controls[0];
  const last = controls[controls.length - 1];
  if (document.activeElement === (event.shiftKey ? first : last)) {
    event.preventDefault();
    (event.shiftKey ? last : first)?.focus();
  }
}

export function ReproductionDialog({ draft, redactionOptions, onApply, onClose, onReset }: ReproductionDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const preconditionsRef = useRef<HTMLTextAreaElement>(null);
  const stepsRef = useRef<HTMLTextAreaElement>(null);
  const [initial] = useState(() => ({
    preconditions: editorText(draft.preconditions),
    steps: editorText(draft.stepsToReproduce),
  }));
  const [errors, setErrors] = useState({ preconditions: '', steps: '' });

  useLayoutEffect(() => {
    const dialog = dialogRef.current!;
    const previous = document.activeElement;
    dialog.showModal();
    stepsRef.current?.focus();
    return () => {
      dialog.close();
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, []);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const preconditionsText = preconditionsRef.current!.value;
    const stepsText = stepsRef.current!.value;
    const edits: FindingReproductionEdits = {};
    const nextErrors = { preconditions: '', steps: '' };

    if (preconditionsText !== initial.preconditions) {
      if (preconditionsText.length >= FINDING_PRECONDITIONS_MAX * (FINDING_LINE_MAX + 1)) {
        nextErrors.preconditions = 'Ön koşul listesini kısaltıp yeniden dene.';
      } else {
        const lines = redactTextLines(preconditionsText, redactionOptions);
        const parsed = FindingPreconditionsSchema.safeParse(lines);
        if (parsed.success) edits.preconditions = parsed.data;
        else if (lines.length > FINDING_PRECONDITIONS_MAX) nextErrors.preconditions = `En fazla ${FINDING_PRECONDITIONS_MAX} ön koşul yaz.`;
        else nextErrors.preconditions = `Her ön koşulu ${FINDING_LINE_MAX} karakterle sınırla.`;
      }
    }
    if (stepsText !== initial.steps) {
      if (stepsText.length >= FINDING_STEPS_MAX * (FINDING_LINE_MAX + 1)) {
        nextErrors.steps = 'Adım listesini kısaltıp yeniden dene.';
      } else {
        const lines = redactTextLines(stepsText, redactionOptions);
        const parsed = FindingStepsSchema.safeParse(lines);
        if (parsed.success) edits.stepsToReproduce = parsed.data;
        else if (lines.length === 0) nextErrors.steps = 'En az bir adım yaz.';
        else if (lines.length > FINDING_STEPS_MAX) nextErrors.steps = `En fazla ${FINDING_STEPS_MAX} adım yaz.`;
        else nextErrors.steps = `Her adımı ${FINDING_LINE_MAX} karakterle sınırla.`;
      }
    }

    if (nextErrors.preconditions || nextErrors.steps) {
      setErrors(nextErrors);
      (nextErrors.preconditions ? preconditionsRef : stepsRef).current?.focus();
      return;
    }
    onApply(edits);
  }

  return (
    <dialog
      ref={dialogRef}
      className="qc-modal qc-reproduction-dialog"
      aria-modal="true"
      aria-labelledby="reproduction-editor-title"
      onKeyDown={keepTabInDialog}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <form className="qc-modal-body" onSubmit={handleSubmit}>
        <div>
          <h2 id="reproduction-editor-title" className="qc-h3">Ön koşulları ve adımları düzenle</h2>
          <p id="reproduction-editor-hint" className="qc-row-meta qc-m-0">Her satıra bir madde yaz.</p>
        </div>
        <div>
          <label htmlFor="reproduction-preconditions" className="qc-label">Ön koşullar</label>
          <textarea
            ref={preconditionsRef}
            id="reproduction-preconditions"
            className="qc-textarea qc-textarea-compact"
            rows={2}
            defaultValue={initial.preconditions}
            aria-invalid={Boolean(errors.preconditions)}
            aria-describedby={errors.preconditions ? 'reproduction-preconditions-error' : 'reproduction-editor-hint'}
          />
          {errors.preconditions && <p id="reproduction-preconditions-error" className="qc-row-meta" role="alert">{errors.preconditions}</p>}
        </div>
        <div>
          <label htmlFor="reproduction-steps" className="qc-label">Yeniden üretme adımları</label>
          <textarea
            ref={stepsRef}
            id="reproduction-steps"
            className="qc-textarea qc-textarea-compact"
            rows={4}
            defaultValue={initial.steps}
            aria-invalid={Boolean(errors.steps)}
            aria-describedby={errors.steps ? 'reproduction-steps-error' : 'reproduction-editor-hint'}
          />
          {errors.steps && <p id="reproduction-steps-error" className="qc-row-meta" role="alert">{errors.steps}</p>}
        </div>
        <div className="qc-wrap-row">
          <button type="submit" className="qc-btn qc-btn-primary">Adımları kaydet</button>
          <button type="button" className="qc-btn qc-btn-ghost" onClick={onClose}>Vazgeç</button>
          {onReset && <button type="button" className="qc-link-btn" onClick={onReset}>Öneriye dön</button>}
        </div>
      </form>
    </dialog>
  );
}
