import type {
  ActionResult,
  AuthClientLike,
  AuthError,
  AuthErrorCode,
  AuthService,
  AuthState,
  SignInResult,
  SessionUserLike,
  SignUpResult,
} from './types';
import {
  normalizeDisplayName,
  validateDisplayName,
  validateEmailFormat,
  validatePasswordLength,
} from './validation';

export const LOCKOUT_MAX_FAILURES = 5;
export const LOCKOUT_WINDOW_MS = 10 * 60 * 1000;
export const AUTH_CHANNEL = 'ecotrack-auth';
const FAILURE_KEY = 'ecotrack-ai:auth-failures';

const MESSAGES: Record<AuthErrorCode, string> = {
  invalid_credentials: 'The email or password is incorrect.',
  rate_limited: 'Too many failed attempts. Wait a few minutes before trying again.',
  weak_password: 'Use a password of at least 8 characters.',
  email_taken: 'An account with this email already exists. Sign in instead.',
  invalid_email: 'Enter a valid email address.',
  invalid_name: 'Enter your name (up to 80 characters).',
  password_mismatch: 'The two passwords do not match.',
  network: 'Could not reach the server. Check your connection and try again.',
  not_configured: 'Accounts are not configured for this copy of EcoTrack AI. You can keep using it as a guest.',
  server_error: 'Something went wrong. Try again in a moment.',
};

export const SIGN_UP_MESSAGE =
  'Account created. Confirm your email address from the message we sent, then sign in.';
export const RESET_MESSAGE = 'If an account exists for this email, a password reset link is on its way.';

const err = (code: AuthErrorCode): AuthError => ({ code, message: MESSAGES[code] });

interface FailureStore {
  get(): Record<string, number[]>;
  set(value: Record<string, number[]>): void;
}

function createFailureStore(): FailureStore {
  let memory: Record<string, number[]> = {};
  return {
    get() {
      try {
        const raw = globalThis.sessionStorage?.getItem(FAILURE_KEY);
        if (raw) return JSON.parse(raw) as Record<string, number[]>;
        return memory;
      } catch {
        return memory;
      }
    },
    set(value) {
      memory = value;
      try {
        globalThis.sessionStorage?.setItem(FAILURE_KEY, JSON.stringify(value));
      } catch {
        /* memory fallback is enough */
      }
    },
  };
}

interface RemoteError {
  message: string;
  status?: number;
  code?: string;
}

function isNetworkError(e: RemoteError | unknown): boolean {
  const m = (e as { message?: string })?.message ?? '';
  return /fetch|network|failed to load|timeout/i.test(m) || (e as { status?: number })?.status === 0;
}

function redirectUrl(path = ''): string {
  const base = typeof window === 'undefined' ? '' : window.location.origin + (import.meta.env?.BASE_URL ?? '/');
  return base + path;
}

export interface AuthServiceOptions {
  now?: () => number;
  /** Set false to skip the BroadcastChannel (tests, unsupported browsers). */
  broadcast?: boolean;
}

export function createAuthService(client: AuthClientLike | null, opts: AuthServiceOptions = {}): AuthService {
  const now = opts.now ?? (() => Date.now());
  const listeners = new Set<(s: AuthState) => void>();
  const failures = createFailureStore();
  let state: AuthState = client ? { mode: 'restoring', configured: true } : { mode: 'guest', configured: false };
  let channel: BroadcastChannel | null = null;
  let signingOut = false;
  let unsubscribeAuth: (() => void) | null = null;

  const setState = (next: AuthState) => {
    state = next;
    listeners.forEach((l) => l(state));
  };
  const fromSession = (session: { user: SessionUserLike } | null): AuthState => {
    if (!session) return { mode: 'guest', configured: true };
    const raw = session.user.user_metadata?.display_name;
    const displayName = typeof raw === 'string' && raw.trim() ? raw.trim() : undefined;
    return {
      mode: 'signedIn',
      configured: true,
      user: { id: session.user.id, email: session.user.email ?? '', ...(displayName ? { displayName } : {}) },
    };
  };

  if (client) {
    if (opts.broadcast !== false && typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel(AUTH_CHANNEL);
      channel.onmessage = (ev: MessageEvent) => {
        if (ev.data === 'signed-out' && state.mode === 'signedIn') setState({ mode: 'guest', configured: true });
      };
    }
    const sub = client.auth.onAuthStateChange((event, session) => {
      // The initial event is handled by getSession below.
      if (event === 'INITIAL_SESSION') return;
      // A sign-out we did not start (for example a failed token refresh) must be explained to the user.
      if (event === 'SIGNED_OUT' && state.mode === 'signedIn' && !signingOut) {
        setState({ mode: 'guest', configured: true, notice: 'session_expired' });
        return;
      }
      setState(fromSession(session));
    });
    unsubscribeAuth = () => sub.data.subscription.unsubscribe();
    client.auth.getSession().then(
      ({ data }) => setState(fromSession(data.session)),
      () => setState({ mode: 'guest', configured: true }),
    );
  }

  const recent = (email: string): number[] =>
    (failures.get()[email] ?? []).filter((t) => now() - t < LOCKOUT_WINDOW_MS);
  const recordFailure = (email: string) => {
    const all = failures.get();
    all[email] = [...recent(email), now()];
    failures.set(all);
  };
  const clearFailures = (email: string) => {
    const all = failures.get();
    delete all[email];
    failures.set(all);
  };

  const guard = <T extends { ok: boolean; error?: AuthError }>(): T | null =>
    client ? null : ({ ok: false, error: err('not_configured') } as T);

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    async signUp(email, password, confirmation, displayName): Promise<SignUpResult> {
      const blocked = guard<SignUpResult>();
      if (blocked) return blocked;
      const e = email.trim();
      if (!validateDisplayName(displayName ?? '')) return { ok: false, error: err('invalid_name') };
      if (!validateEmailFormat(e)) return { ok: false, error: err('invalid_email') };
      if (!validatePasswordLength(password)) return { ok: false, error: err('weak_password') };
      if (password !== confirmation) return { ok: false, error: err('password_mismatch') };
      try {
        // The name travels as auth user metadata; a database trigger copies it into public.profiles.
        const { data, error } = await client!.auth.signUp({
          email: e,
          password,
          options: { data: { display_name: normalizeDisplayName(displayName) } },
        });
        if (error && isNetworkError(error)) return { ok: false, error: err('network') };
        if (error && (error.status === 429 || error.code === 'over_request_rate_limit'))
          return { ok: false, error: err('rate_limited') };
        if (error && (error.code === 'weak_password' || error.status === 422 && /password/i.test(error.message)))
          return { ok: false, error: err('weak_password') };
        if (error && (error.code === 'user_already_exists' || /already (been )?registered/i.test(error.message)))
          return { ok: false, error: err('email_taken') };
        if (error) return { ok: false, error: err('server_error') };
        const session = (data as { session?: { user: SessionUserLike } | null } | null)?.session;
        if (session) {
          setState(fromSession(session));
          return { ok: true, signedIn: true };
        }
        // No session: the project still has email confirmation on.
        return { ok: true, message: SIGN_UP_MESSAGE };
      } catch {
        return { ok: false, error: err('network') };
      }
    },

    async signIn(email, password): Promise<SignInResult> {
      const blocked = guard<SignInResult>();
      if (blocked) return blocked;
      const e = email.trim().toLowerCase();
      if (!validateEmailFormat(e)) return { ok: false, error: err('invalid_email') };
      if (recent(e).length >= LOCKOUT_MAX_FAILURES) return { ok: false, error: err('rate_limited') };
      try {
        const { error } = await client!.auth.signInWithPassword({ email: e, password });
        if (!error) {
          clearFailures(e);
          return { ok: true };
        }
        if (isNetworkError(error)) return { ok: false, error: err('network') };
        if (error.status === 429 || error.code === 'over_request_rate_limit')
          return { ok: false, error: err('rate_limited') };
        if (error.status !== undefined && error.status >= 500) return { ok: false, error: err('server_error') };
        recordFailure(e);
        return { ok: false, error: err('invalid_credentials') };
      } catch {
        return { ok: false, error: err('network') };
      }
    },

    async signOut() {
      if (!client) return;
      signingOut = true;
      try {
        await client.auth.signOut();
      } catch {
        /* local state is cleared regardless */
      }
      setState({ mode: 'guest', configured: true });
      signingOut = false;
      channel?.postMessage('signed-out');
    },

    async requestPasswordReset(email) {
      if (!client) return { ok: true };
      const e = email.trim();
      if (validateEmailFormat(e)) {
        try {
          await client.auth.resetPasswordForEmail(e, { redirectTo: redirectUrl('#/update-password') });
        } catch {
          /* same response regardless of outcome */
        }
      }
      return { ok: true };
    },

    async updatePassword(newPassword, confirmation): Promise<ActionResult> {
      const blocked = guard<ActionResult>();
      if (blocked) return blocked;
      if (!validatePasswordLength(newPassword)) return { ok: false, error: err('weak_password') };
      if (newPassword !== confirmation) return { ok: false, error: err('password_mismatch') };
      try {
        const { error } = await client!.auth.updateUser({ password: newPassword });
        if (!error) return { ok: true };
        return { ok: false, error: err(isNetworkError(error) ? 'network' : 'server_error') };
      } catch {
        return { ok: false, error: err('network') };
      }
    },

    dispose() {
      unsubscribeAuth?.();
      channel?.close();
      listeners.clear();
    },
  };
}
