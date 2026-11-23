/**
 * ConfirmDialog — modal confirmation for destructive actions (NFR-5).
 *
 * Props (keep stable, reused by other screens):
 *   open: boolean            render nothing when false
 *   title: string            dialog heading (accessible name)
 *   message: string          body text (accessible description)
 *   confirmLabel: string     text of the confirm button
 *   onConfirm(): void
 *   onCancel(): void         called by the Cancel button, Escape and a backdrop tap
 *   destructive?: boolean    styles the confirm button as dangerous
 *
 * role="alertdialog"; focus moves to Cancel on open (safe default) and returns to the previously focused element on close.
 */
import { useEffect, useId, useRef } from 'react';
import { t } from '../i18n';
import './components.css';

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  onConfirm(): void;
  onCancel(): void;
  destructive?: boolean;
}

export default function ConfirmDialog({ open, title, message, confirmLabel, onConfirm, onCancel, destructive }: ConfirmDialogProps) {
  const id = useId();
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    cancelRef.current?.focus();
    return () => previous?.focus?.();
  }, [open]);

  if (!open) return null;
  return (
    <div className="modal-backdrop" onClick={(e) => e.target === e.currentTarget && onCancel()}>
      <div
        className="modal"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-msg`}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation();
            onCancel();
          }
        }}
      >
        <h2 id={`${id}-title`}>{title}</h2>
        <p id={`${id}-msg`}>{message}</p>
        <div className="modal-actions">
          <button ref={cancelRef} type="button" onClick={onCancel}>
            {t('common.cancel')}
          </button>
          <button type="button" className={destructive ? 'danger' : 'primary'} onClick={onConfirm}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
