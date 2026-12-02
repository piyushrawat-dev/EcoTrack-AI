import { useState, type FormEvent } from 'react';
import { APP_HREF, RESET_PASSWORD_HREF } from '../../home/useRoute';
import { useAuth } from '../AuthContext';
import { validatePasswordLength } from '../validation';
import { AuthField, AuthFormLayout, useFocusInvalidOnSubmit } from './AuthFormLayout';
import { NotConfigured } from './SignInScreen';

/** Shown after the user follows the emailed reset link, which signs them in with a recovery session. */
export function PasswordUpdateScreen() {
  const { service, state } = useAuth();
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{ password?: string; confirmation?: string }>({});
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const { formRef, bump } = useFocusInvalidOnSubmit();

  if (!state.configured) return <NotConfigured title="Choose a new password" />;
  if (state.mode === 'restoring') return <p role="status">Checking your reset link…</p>;
  if (state.mode === 'guest') {
    return (
      <AuthFormLayout
        title="Reset link expired"
        intro="This reset link is invalid or has expired. Request a new one."
        footer={<a className="auth-link" href={RESET_PASSWORD_HREF}>Request a new link</a>}
      >
        {null}
      </AuthFormLayout>
    );
  }

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (pending) return;
    const errs: typeof fieldErrors = {};
    if (!validatePasswordLength(password)) errs.password = 'Use at least 8 characters.';
    if (confirmation !== password) errs.confirmation = 'The two passwords do not match.';
    setFieldErrors(errs);
    setError(null);
    if (Object.keys(errs).length > 0) {
      bump();
      return;
    }
    setPending(true);
    try {
      const result = await service.updatePassword(password, confirmation);
      if (result.ok) setNotice('Your password has been updated.');
      else setError(result.error?.message ?? 'Something went wrong. Try again in a moment.');
    } finally {
      setPending(false);
    }
  };

  return (
    <AuthFormLayout
      title="Choose a new password"
      error={error}
      notice={notice}
      footer={<a className="auth-link" href={APP_HREF}>Go to the dashboard</a>}
    >
      <form ref={formRef} className="auth-form" onSubmit={onSubmit} noValidate aria-busy={pending}>
        <AuthField name="password" label="New password" type="password" value={password} onChange={setPassword} error={fieldErrors.password} hint="At least 8 characters." autoComplete="new-password" disabled={pending} />
        <AuthField name="passwordConfirmation" label="Confirm new password" type="password" value={confirmation} onChange={setConfirmation} error={fieldErrors.confirmation} autoComplete="new-password" disabled={pending} />
        <div className="auth-actions">
          <button type="submit" className="auth-btn" disabled={pending}>
            {pending ? 'Saving…' : 'Update password'}
          </button>
        </div>
      </form>
    </AuthFormLayout>
  );
}
