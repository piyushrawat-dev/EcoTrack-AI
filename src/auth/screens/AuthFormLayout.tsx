import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { HOME_HREF } from '../../home/useRoute';
import './authScreens.css';

export interface AuthFormLayoutProps {
  title: string;
  intro?: ReactNode;
  /** Text for the assertive live region: validation or authentication errors. */
  error?: string | null;
  /** Polite status text, e.g. "check your email". */
  notice?: string | null;
  children: ReactNode;
  footer?: ReactNode;
}

/** Shared frame: landmarks, one h1, token styling and the live region. */
export function AuthFormLayout({ title, intro, error, notice, children, footer }: AuthFormLayoutProps) {
  return (
    <div className="auth">
      <a className="auth-skip" href="#main-content">
        Skip to main content
      </a>
      <header className="auth-header">
        <p className="auth-brand">EcoTrack AI</p>
        <a className="auth-link" href={HOME_HREF}>
          Back to home page
        </a>
      </header>
      <main id="main-content" className="auth-main" tabIndex={-1}>
        <aside className="auth-aside" aria-label="About accounts">
          <p className="auth-aside-figure">Your footprint, on every device.</p>
          <p className="auth-aside-text">
            An account keeps your activity log in one place and in sync. Guest mode still works fully, with data on this device only.
          </p>
        </aside>
        <section className="auth-card" aria-labelledby="auth-title">
          <h1 id="auth-title" className="auth-title">
            {title}
          </h1>
          {intro && <p className="auth-intro">{intro}</p>}
          <FormErrorLiveRegion message={error ?? null} />
          <p role="status" className="auth-alert auth-alert--ok" hidden={!notice}>
            {notice}
          </p>
          {children}
          {footer && <p className="auth-footer-links">{footer}</p>}
        </section>
      </main>
    </div>
  );
}

/** Always mounted so assistive tech announces text changes. */
export function FormErrorLiveRegion({ message }: { message: string | null }) {
  return (
    <p role="alert" aria-live="assertive" className="auth-alert" hidden={!message}>
      {message}
    </p>
  );
}

export interface AuthFieldProps {
  name: string;
  label: string;
  type?: 'email' | 'password' | 'text';
  value: string;
  onChange: (v: string) => void;
  error?: string | null;
  hint?: string;
  autoComplete: string;
  disabled?: boolean;
}

export function AuthField({ name, label, type = 'text', value, onChange, error, hint, autoComplete, disabled }: AuthFieldProps) {
  const id = useId();
  const [shown, setShown] = useState(false);
  const isPassword = type === 'password';
  const describedBy = [error ? `${id}-err` : null, hint ? `${id}-hint` : null].filter(Boolean).join(' ') || undefined;
  return (
    <div className={`auth-field${error ? ' auth-field--invalid' : ''}`}>
      <label className="auth-label" htmlFor={id}>
        {label}
      </label>
      <div className="auth-input-wrap">
        <input
          id={id}
          name={name}
          className="auth-input"
          type={isPassword && shown ? 'text' : type}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          autoComplete={autoComplete}
          aria-invalid={error ? 'true' : undefined}
          aria-describedby={describedBy}
          disabled={disabled}
          spellCheck={false}
          autoCapitalize="none"
        />
        {isPassword && (
          <button
            type="button"
            className="auth-toggle"
            aria-pressed={shown}
            aria-controls={id}
            onClick={() => setShown((s) => !s)}
          >
            {shown ? 'Hide password' : 'Show password'}
          </button>
        )}
      </div>
      {hint && (
        <p id={`${id}-hint`} className="auth-hint">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-err`} className="auth-error">
          {error}
        </p>
      )}
    </div>
  );
}

/** Moves focus to the first field flagged invalid after a failed submit. */
export function focusFirstInvalidField(form: HTMLFormElement | null): void {
  form?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
}

/** Call `bump()` after setting field errors; focus moves once the invalid state has rendered. */
export function useFocusInvalidOnSubmit() {
  const formRef = useRef<HTMLFormElement>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (attempt > 0) focusFirstInvalidField(formRef.current);
  }, [attempt]);
  return { formRef, bump: () => setAttempt((n) => n + 1) };
}

