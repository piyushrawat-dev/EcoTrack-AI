import { useState, type FormEvent } from 'react';
import { RESET_PASSWORD_HREF, SIGN_UP_HREF, APP_HREF, redirectParamFromHash } from '../../home/useRoute';
import { useAuth } from '../AuthContext';
import { hashForPath } from '../routeGuard';
import { validateEmailFormat } from '../validation';
import { AuthField, AuthFormLayout, useFocusInvalidOnSubmit } from './AuthFormLayout';

export function NotConfigured({ title }: { title: string }) {
  return (
    <AuthFormLayout
      title={title}
      error={null}
      intro="Accounts are not set up for this copy of EcoTrack AI, so everything stays on this device."
      footer={<a className="auth-link" href={APP_HREF}>Continue as guest</a>}
    >
      {null}
    </AuthFormLayout>
  );
}

export function SignInScreen() {
  const { service, state } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});
  const [error, setError] = useState<string | null>(null);
  const [canResend, setCanResend] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const { formRef, bump } = useFocusInvalidOnSubmit();

  if (!state.configured) return <NotConfigured title="Sign in" />;

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (pending) return;
    const errs: typeof fieldErrors = {};
    if (!validateEmailFormat(email)) errs.email = 'Enter a valid email address.';
    if (password.length === 0) errs.password = 'Enter your password.';
    setFieldErrors(errs);
    setError(null);
    setNotice(null);
    if (errs.email || errs.password) {
      bump();
      return;
    }
    setPending(true);
    try {
      const result = await service.signIn(email, password);
      if (result.ok) {
        window.location.hash = hashForPath(redirectParamFromHash(window.location.hash) ?? '/');
        return;
      }
      setCanResend(result.error?.code === 'email_not_confirmed');
      setError(result.error?.message ?? 'Something went wrong. Try again in a moment.');
      // Email stays filled so a network retry is one click; the password is kept too.
    } finally {
      setPending(false);
    }
  };

  return (
    <AuthFormLayout
      title="Sign in"
      intro="Welcome back. Sign in to load your saved activity."
      error={error}
      notice={notice}
      footer={
        <>
          <a className="auth-link" href={SIGN_UP_HREF}>Create an account</a>
          <a className="auth-link" href={RESET_PASSWORD_HREF}>Forgot your password?</a>
          <a className="auth-link" href={APP_HREF}>Continue as guest</a>
        </>
      }
    >
      <form ref={formRef} className="auth-form" onSubmit={onSubmit} noValidate aria-busy={pending}>
        <AuthField name="email" label="Email" type="email" value={email} onChange={setEmail} error={fieldErrors.email} autoComplete="email" disabled={pending} />
        <AuthField name="password" label="Password" type="password" value={password} onChange={setPassword} error={fieldErrors.password} autoComplete="current-password" disabled={pending} />
        <div className="auth-actions">
          <button type="submit" className="auth-btn" disabled={pending}>
            {pending ? 'Signing in…' : 'Sign in'}
          </button>
          {canResend && (
            <button
              type="button"
              className="auth-btn auth-btn--ghost"
              onClick={() => {
                void service.resendConfirmationEmail(email).then(() => setNotice('If this email needs confirming, a new link is on its way.'));
              }}
            >
              Resend confirmation email
            </button>
          )}
        </div>
      </form>
    </AuthFormLayout>
  );
}
