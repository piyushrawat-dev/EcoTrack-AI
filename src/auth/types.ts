export type AuthErrorCode =
  | 'invalid_credentials'
  | 'email_not_confirmed'
  | 'rate_limited'
  | 'weak_password'
  | 'invalid_email'
  | 'password_mismatch'
  | 'network'
  | 'not_configured'
  | 'server_error';

export interface AuthError {
  code: AuthErrorCode;
  message: string;
}

export interface AuthUser {
  id: string;
  email: string;
}

/** `guest`: no session. `restoring`: checking for a stored session. `signedIn`: valid session. */
export type AuthState =
  | { mode: 'guest'; configured: boolean; notice?: 'session_expired' }
  | { mode: 'restoring'; configured: true }
  | { mode: 'signedIn'; configured: true; user: AuthUser };

export interface SignUpResult {
  ok: boolean;
  /** Identical for new and existing emails (non-enumeration). */
  message?: string;
  error?: AuthError;
}

export interface SignInResult {
  ok: boolean;
  error?: AuthError;
}

export interface ActionResult {
  ok: boolean;
  error?: AuthError;
}

export interface AuthService {
  getState(): AuthState;
  subscribe(listener: (state: AuthState) => void): () => void;
  signUp(email: string, password: string, passwordConfirmation: string): Promise<SignUpResult>;
  signIn(email: string, password: string): Promise<SignInResult>;
  signOut(): Promise<void>;
  requestPasswordReset(email: string): Promise<{ ok: boolean }>;
  updatePassword(newPassword: string, confirmation: string): Promise<ActionResult>;
  resendConfirmationEmail(email: string): Promise<void>;
  /** Releases listeners and the broadcast channel. */
  dispose(): void;
}

/** The subset of the Supabase auth client the service uses. Lets tests inject a mock. */
export interface AuthClientLike {
  auth: {
    getSession(): Promise<{
      data: { session: { user: { id: string; email?: string | null } } | null };
      error?: unknown;
    }>;
    onAuthStateChange(
      cb: (event: string, session: { user: { id: string; email?: string | null } } | null) => void,
    ): { data: { subscription: { unsubscribe(): void } } };
    signUp(args: {
      email: string;
      password: string;
      options?: { emailRedirectTo?: string };
    }): Promise<{ data: unknown; error: { message: string; status?: number; code?: string } | null }>;
    signInWithPassword(args: {
      email: string;
      password: string;
    }): Promise<{ data: unknown; error: { message: string; status?: number; code?: string } | null }>;
    signOut(): Promise<{ error: { message: string } | null }>;
    resetPasswordForEmail(
      email: string,
      options?: { redirectTo?: string },
    ): Promise<{ data: unknown; error: { message: string; status?: number; code?: string } | null }>;
    updateUser(attrs: {
      password: string;
    }): Promise<{ data: unknown; error: { message: string; status?: number; code?: string } | null }>;
    resend(args: {
      type: 'signup';
      email: string;
      options?: { emailRedirectTo?: string };
    }): Promise<{ data: unknown; error: { message: string; status?: number; code?: string } | null }>;
  };
}

