import { useState } from 'react';

/**
 * A button that asks "are you sure?" on the page itself before acting. Browser pop-ups
 * (window.confirm / prompt) are blocked or auto-dismissed in some browsers and in-app views,
 * which made buttons silently do nothing.
 */
export function ConfirmButton({
  label, question, confirmLabel, onConfirm, className = 'danger', disabled,
}: {
  label: string;
  question: string;
  confirmLabel?: string;
  onConfirm: () => Promise<void> | void;
  className?: string;
  disabled?: boolean;
}) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!asking) return <button className={className} disabled={disabled} onClick={() => setAsking(true)}>{label}</button>;
  return (
    <span className="confirm-inline" role="group" aria-label={question}>
      <span className="small">{question}</span>
      <button
        className="danger"
        disabled={busy}
        autoFocus
        onClick={async () => {
          setBusy(true);
          try {
            await onConfirm();
          } finally {
            setBusy(false);
            setAsking(false);
          }
        }}
      >
        {busy ? 'One moment…' : confirmLabel ?? label}
      </button>
      <button className="secondary" disabled={busy} onClick={() => setAsking(false)}>Cancel</button>
    </span>
  );
}
