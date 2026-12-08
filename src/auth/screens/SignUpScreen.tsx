import { useState, type FormEvent } from 'react';
import { APP_HREF, SIGN_IN_HREF, redirectParamFromHash } from '../../home/useRoute';
import { useAuth } from '../AuthContext';
import { hashForPath } from '../routeGuard';
import { MAX_DISPLAY_NAME_LENGTH, validateDisplayName, validateEmailFormat, validatePasswordLength } from '../validation';
import { AuthField, AuthFormLayout, useFocusInvalidOnSubmit } from './AuthFormLayout';
import { NotConfigured } from './SignInScreen';

export function SignUpScreen() {
  const { service, state } = useAuth();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{ name?: string; email?: string; password?: string; confirmation?: string }>({});
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const { formRef, bump } = useFocusInvalidOnSubmit();

  if (!state.configured) return <NotConfigured title="Create an account" />;

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (pending) return;
    const errs: typeof fieldErrors = {};
    if (!validateDisplayName(name)) errs.name = name.trim().length === 0 ? 'Enter your name.' : `Use up to ${MAX_DISPLAY_NAME_LENGTH} characters, without control characters.`;
    if (!validateEmailFormat(email)) errs.email = 'Enter a valid email address.';
    if (!validatePasswordLength(password)) errs.password = 'Use at least 8 characters.';
    if (confirmation !== password) errs.confirmation = 'The two passwords do not match.';
    setFieldErrors(errs);
    setError(null);
    setNotice(null);
    if (Object.keys(errs).length > 0) {
      bump();
      return;
    }
    setPending(true);
    try {
      const result = await service.signUp(email, password, confirmation, name);
      if (result.ok && result.signedIn) {
        window.location.hash = hashForPath(redirectParamFromHash(window.location.hash) ?? '/');
        return;
      }
      if (result.ok) setNotice(result.message ?? null);
      else setError(result.error?.message ?? 'Something went wrong. Try again in a moment.');
    } finally {
      setPending(false);
    }
  };

  return (
    <AuthFormLayout
      title="Create an account"
      intro="Save your footprint data to your account and use it on any device."
      error={error}
      notice={notice}
      footer={
        <>
          <a className="auth-link" href={SIGN_IN_HREF}>I already have an account</a>
          <a className="auth-link" href={APP_HREF}>Continue as guest</a>
        </>
      }
    >
      <form ref={formRef} className="auth-form" onSubmit={onSubmit} noValidate aria-busy={pending}>
        <AuthField name="name" label="Name" value={name} onChange={setName} error={fieldErrors.name} hint="Shown on your account page." autoComplete="name" disabled={pending} />
        <AuthField name="email" label="Email" type="email" value={email} onChange={setEmail} error={fieldErrors.email} autoComplete="email" disabled={pending} />
        <AuthField name="password" label="Password" type="password" value={password} onChange={setPassword} error={fieldErrors.password} hint="At least 8 characters." autoComplete="new-password" disabled={pending} />
        <AuthField name="passwordConfirmation" label="Confirm password" type="password" value={confirmation} onChange={setConfirmation} error={fieldErrors.confirmation} autoComplete="new-password" disabled={pending} />
        <div className="auth-actions">
          <button type="submit" className="auth-btn" disabled={pending}>
            {pending ? 'Creating account…' : 'Create account'}
          </button>
        </div>
      </form>
    </AuthFormLayout>
  );
}
