import { describe, expect, it, vi } from 'vitest';
import { createAuthService, LOCKOUT_MAX_FAILURES, SIGN_UP_MESSAGE } from './authService';
import type { AuthClientLike } from './types';

type Session = { user: { id: string; email?: string | null } } | null;
type Err = { message: string; status?: number; code?: string } | null;

function mockClient(over: { session?: Session; signInError?: Err; signUpError?: Err } = {}) {
  let listener: ((e: string, s: Session) => void) | null = null;
  const signUp = vi.fn(async () => ({ data: {}, error: over.signUpError ?? null }));
  const signInWithPassword = vi.fn(async () => ({ data: {}, error: over.signInError ?? null }));
  const signOut = vi.fn(async () => ({ error: null }));
  const resetPasswordForEmail = vi.fn(async () => ({ data: {}, error: null }));
  const client: AuthClientLike = {
    auth: {
      getSession: vi.fn(async () => ({ data: { session: over.session ?? null } })),
      onAuthStateChange: (cb) => {
        listener = cb;
        return { data: { subscription: { unsubscribe: vi.fn() } } };
      },
      signUp,
      signInWithPassword,
      signOut,
      resetPasswordForEmail,
      updateUser: vi.fn(async () => ({ data: {}, error: null })),
      resend: vi.fn(async () => ({ data: {}, error: null })),
    },
  };
  return { client, signUp, signInWithPassword, signOut, emit: (e: string, s: Session) => listener?.(e, s) };
}

const tick = () => new Promise((r) => setTimeout(r, 10));

describe('createAuthService', () => {
  it('is guest and unconfigured without a client', async () => {
    const svc = createAuthService(null);
    expect(svc.getState()).toEqual({ mode: 'guest', configured: false });
    expect((await svc.signIn('a@b.co', 'password1')).error?.code).toBe('not_configured');
  });

  it('restores a stored session: restoring then signedIn', async () => {
    const { client } = mockClient({ session: { user: { id: 'u1', email: 'a@b.co' } } });
    const svc = createAuthService(client, { broadcast: false });
    expect(svc.getState().mode).toBe('restoring');
    await tick();
    expect(svc.getState()).toEqual({ mode: 'signedIn', configured: true, user: { id: 'u1', email: 'a@b.co' } });
  });

  it('goes to guest when there is no stored session', async () => {
    const { client } = mockClient();
    const svc = createAuthService(client, { broadcast: false });
    await tick();
    expect(svc.getState()).toEqual({ mode: 'guest', configured: true });
  });

  it('follows auth state changes such as token refresh and sign-in', async () => {
    const m = mockClient();
    const svc = createAuthService(m.client, { broadcast: false });
    await tick();
    m.emit('SIGNED_IN', { user: { id: 'u2', email: 'x@y.co' } });
    expect(svc.getState().mode).toBe('signedIn');
  });

  it('sign up: validates, asks for email confirmation, and answers identically for existing emails', async () => {
    const fresh = mockClient();
    const existing = mockClient({ signUpError: { message: 'User already registered', status: 422, code: 'user_already_exists' } });
    const a = await createAuthService(fresh.client, { broadcast: false }).signUp('a@b.co', 'password1', 'password1');
    const b = await createAuthService(existing.client, { broadcast: false }).signUp('a@b.co', 'password1', 'password1');
    expect(a).toEqual({ ok: true, message: SIGN_UP_MESSAGE });
    expect(b).toEqual(a);
    expect(fresh.signUp).toHaveBeenCalledWith(expect.objectContaining({ email: 'a@b.co', options: expect.objectContaining({ emailRedirectTo: expect.any(String) }) }));
  });

  it('sign up rejects bad input without calling Supabase', async () => {
    const m = mockClient();
    const svc = createAuthService(m.client, { broadcast: false });
    expect((await svc.signUp('nope', 'password1', 'password1')).error?.code).toBe('invalid_email');
    expect((await svc.signUp('a@b.co', 'short', 'short')).error?.code).toBe('weak_password');
    expect((await svc.signUp('a@b.co', 'password1', 'password2')).error?.code).toBe('password_mismatch');
    expect(m.signUp).not.toHaveBeenCalled();
  });

  it('sign in succeeds', async () => {
    const m = mockClient();
    const svc = createAuthService(m.client, { broadcast: false });
    expect(await svc.signIn('A@B.co', 'password1')).toEqual({ ok: true });
    expect(m.signInWithPassword).toHaveBeenCalledWith({ email: 'a@b.co', password: 'password1' });
  });

  it('maps bad credentials to one code and keeps unconfirmed email separate', async () => {
    const bad = mockClient({ signInError: { message: 'Invalid login credentials', status: 400, code: 'invalid_credentials' } });
    const unconfirmed = mockClient({ signInError: { message: 'Email not confirmed', status: 400, code: 'email_not_confirmed' } });
    expect((await createAuthService(bad.client, { broadcast: false }).signIn('a@b.co', 'x')).error?.code).toBe('invalid_credentials');
    expect((await createAuthService(unconfirmed.client, { broadcast: false }).signIn('a@b.co', 'x')).error?.code).toBe('email_not_confirmed');
  });

  it('locks out after repeated failures within the window and recovers after it', async () => {
    let t = 1_000_000;
    const m = mockClient({ signInError: { message: 'Invalid login credentials', status: 400 } });
    const svc = createAuthService(m.client, { broadcast: false, now: () => t });
    for (let i = 0; i < LOCKOUT_MAX_FAILURES; i += 1) {
      expect((await svc.signIn('a@b.co', 'x')).error?.code).toBe('invalid_credentials');
    }
    expect((await svc.signIn('a@b.co', 'x')).error?.code).toBe('rate_limited');
    expect(m.signInWithPassword).toHaveBeenCalledTimes(LOCKOUT_MAX_FAILURES);
    t += 10 * 60 * 1000 + 1;
    expect((await svc.signIn('a@b.co', 'x')).error?.code).toBe('invalid_credentials');
  });

  it('reports network failures separately', async () => {
    const m = mockClient({ signInError: { message: 'Failed to fetch' } });
    const svc = createAuthService(m.client, { broadcast: false });
    expect((await svc.signIn('a@b.co', 'x')).error?.code).toBe('network');
  });

  it('sign out clears state and signs other tabs out through the broadcast channel', async () => {
    const a = mockClient({ session: { user: { id: 'u1', email: 'a@b.co' } } });
    const b = mockClient({ session: { user: { id: 'u1', email: 'a@b.co' } } });
    const tabA = createAuthService(a.client);
    const tabB = createAuthService(b.client);
    await tick();
    expect(tabB.getState().mode).toBe('signedIn');
    await tabA.signOut();
    await tick();
    expect(a.signOut).toHaveBeenCalled();
    expect(tabA.getState().mode).toBe('guest');
    expect(tabB.getState().mode).toBe('guest');
    tabA.dispose();
    tabB.dispose();
  });

  it('password reset gives the same answer for any email', async () => {
    const m = mockClient();
    const svc = createAuthService(m.client, { broadcast: false });
    expect(await svc.requestPasswordReset('a@b.co')).toEqual({ ok: true });
    expect(await svc.requestPasswordReset('not-an-email')).toEqual({ ok: true });
  });
  it('sign up reports server errors instead of claiming an email was sent', async () => {
    const m = mockClient({ signUpError: { message: 'Error sending confirmation email', status: 500 } });
    const svc = createAuthService(m.client, { broadcast: false });
    const r = await svc.signUp('a@b.co', 'password1', 'password1');
    expect(r.ok).toBe(false);
    expect(r.error?.code).toBe('server_error');
  });
  it('explains an unsolicited sign-out, but not one the user started', async () => {
    const m = mockClient({ session: { user: { id: 'u1', email: 'a@b.co' } } });
    const svc = createAuthService(m.client, { broadcast: false });
    await tick();
    m.emit('SIGNED_OUT', null);
    expect(svc.getState()).toEqual({ mode: 'guest', configured: true, notice: 'session_expired' });
    const m2 = mockClient({ session: { user: { id: 'u1', email: 'a@b.co' } } });
    const svc2 = createAuthService(m2.client, { broadcast: false });
    await tick();
    await svc2.signOut();
    m2.emit('SIGNED_OUT', null);
    expect(svc2.getState()).toEqual({ mode: 'guest', configured: true });
  });});
