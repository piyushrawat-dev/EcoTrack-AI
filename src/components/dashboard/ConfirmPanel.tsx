import { useEffect, useId, useRef, type KeyboardEvent } from 'react';
import './confirmPanel.css';

export interface ConfirmPanelProps {
  /** A short question such as "Remove 11 entries?". Labels the dialog. */
  title: string;
  /** What will happen, in plain words. Describes the dialog. */
  description: string;
  /** Text of the button that carries out the action. */
  confirmLabel: string;
  cancelLabel?: string;
  /** While true, both buttons are disabled and Escape does nothing. */
  busy?: boolean;
  onConfirm: () => void;
  /** Called by Cancel and by Escape. The caller closes the panel and returns focus to its trigger. */
  onCancel: () => void;
}

/**
 * Inline confirmation for an action that cannot be undone, as a non-modal alertdialog. It opens with
 * focus on Cancel, so an Enter or Space pressed straight away never confirms by accident.
 */
export function ConfirmPanel({
  title,
  description,
  confirmLabel,
  cancelLabel = 'Cancel',
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmPanelProps) {
  const titleId = useId();
  const descriptionId = useId();
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    cancelRef.current?.focus();
  }, []);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Escape' || busy) return;
    event.stopPropagation();
    onCancel();
  };

  return (
    <div className="cp" role="alertdialog" aria-labelledby={titleId} aria-describedby={descriptionId} onKeyDown={onKeyDown}>
      <h3 className="cp-title" id={titleId}>
        {title}
      </h3>
      <p className="cp-text" id={descriptionId}>
        {description}
      </p>
      <div className="cp-actions">
        <button type="button" className="cp-button cp-button--danger" onClick={onConfirm} disabled={busy}>
          {confirmLabel}
        </button>
        <button type="button" ref={cancelRef} className="cp-button" onClick={onCancel} disabled={busy}>
          {cancelLabel}
        </button>
      </div>
    </div>
  );
}
