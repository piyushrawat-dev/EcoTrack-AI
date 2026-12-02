import { useState, type FormEvent } from 'react';
import { SIGN_IN_HREF } from '../../home/useRoute';
import { RESET_MESSAGE } from '../authService';
import { useAuth } from '../AuthContext';
import { validateEmailFormat } from '../validation';
import { AuthField, AuthFormLayout, useFocusInvalidOnSubmit } from './AuthFormLayout';
import { NotConfigured } from './SignInScreen';

export function PasswordResetRequestScreen() {
  const { service, state } = useAuth();
  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState<string | undefined>();
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const { formRef, bump } = useFocusInvalidOnSubmit();

  if (!state.configured) return <NotConfigured title="Reset your password" />;

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (pending) return;
    setNotice(null);
    if (!validateEmailFormat(email)) {
      setEmailError('Enter a valid email address.');
      bump();
      return;
    }
    setEmailError(undefined);
    setPending(true);
    try {
      await service.requestPasswordReset(email);
      setNotice(RESET_MESSAGE);
    } finally {
      setPending(false);
    }
  };

  return (
    <AuthFormLayout
      title="Reset your password"
      intro="Enter your email and we will send a reset link."
      notice={notice}
      footer={<a className="auth-link" href={SIGN_IN_HREF}>Back to sign in</a>}
    >
      <form ref={formRef} className="auth-form" onSubmit={onSubmit} noValidate aria-busy={pending}>
        <AuthField name="email" label="Email" type="email" value={email} onChange={setEmail} error={emailError} autoComplete="email" disabled={pending} />
        <div className="auth-actions">
          <button type="submit" className="auth-btn" disabled={pending}>
            {pending ? 'Sending…' : 'Send reset link'}
          </button>
        </div>
      </form>
    </AuthFormLayout>
  );
}
