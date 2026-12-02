import { useEffect, useRef } from 'react';

export interface MigrationPromptProps {
  count: number;
  busy: boolean;
  error: string | null;
  onMigrate: () => void;
  onDecline: () => void;
}

/** Accessible modal offering to copy guest data into the account. Escape and "Not now" decline. */
export function MigrationPrompt({ count, busy, error, onMigrate, onDecline }: MigrationPromptProps) {
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    first.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onDecline();
      if (e.key === 'Tab') {
        const buttons = Array.from(document.querySelectorAll<HTMLButtonElement>('.auth-modal button:not(:disabled)'));
        if (buttons.length === 0) return;
        const firstBtn = buttons[0]!;
        const last = buttons[buttons.length - 1]!;
        if (e.shiftKey && document.activeElement === firstBtn) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          firstBtn.focus();
        }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [busy, onDecline]);
  return (
    <div className="auth-modal-backdrop">
      <div className="auth-card auth-modal" role="dialog" aria-modal="true" aria-labelledby="migrate-title">
        <h2 id="migrate-title" className="auth-title">Move your data to your account?</h2>
        <p className="auth-intro">
          This device has {count} saved {count === 1 ? 'activity' : 'activities'} from guest mode. Move {count === 1 ? 'it' : 'them'} to your account to keep {count === 1 ? 'it' : 'them'} in sync.
        </p>
        <p role="alert" className="auth-alert" hidden={!error}>{error}</p>
        <div className="auth-actions">
          <button ref={first} type="button" className="auth-btn" onClick={onMigrate} disabled={busy}>
            {busy ? 'Moving…' : error ? 'Try again' : 'Move my data'}
          </button>
          <button type="button" className="auth-btn auth-btn--ghost" onClick={onDecline} disabled={busy}>
            Not now
          </button>
        </div>
      </div>
    </div>
  );
}
