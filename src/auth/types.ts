export type AuthErrorCode =
  | 'invalid_credentials'
  | 'rate_limited'
  | 'weak_password'
  | 'email_taken'
  | 'invalid_email'
  | 'invalid_name'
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
  /** Name given at sign-up (auth user metadata display_name). Absent for accounts created before names were collected. */
  displayName?: string;
}

/** The session user fields the auth service reads. */
export interface SessionUserLike {
  id: string;
  email?: string | null;
  user_metadata?: Record<string, unknown> | null;
}

/** `guest`: no session. `restoring`: checking for a stored session. `signedIn`: valid session. */
export type AuthState =
  | { mode: 'guest'; configured: boolean; notice?: 'session_expired' }
  | { mode: 'restoring'; configured: true }
  | { mode: 'signedIn'; configured: true; user: AuthUser };

export interface SignUpResult {
  ok: boolean;
  /** True when sign-up returned a session and the user is now signed in. */
  signedIn?: boolean;
  /** Set when sign-up succeeded without a session (email confirmation still required by the project). */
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
  signUp(
    email: string,
    password: string,
    passwordConfirmation: string,
    displayName: string,
  ): Promise<SignUpResult>;
  signIn(email: string, password: string): Promise<SignInResult>;
  signOut(): Promise<void>;
  requestPasswordReset(email: string): Promise<{ ok: boolean }>;
  updatePassword(newPassword: string, confirmation: string): Promise<ActionResult>;
  /** Releases listeners and the broadcast channel. */
  dispose(): void;
}

/** The subset of the Supabase auth client the service uses. Lets tests inject a mock. */
export interface AuthClientLike {
  auth: {
    getSession(): Promise<{
      data: { session: { user: SessionUserLike } | null };
      error?: unknown;
    }>;
    onAuthStateChange(
      cb: (event: string, session: { user: SessionUserLike } | null) => void,
    ): { data: { subscription: { unsubscribe(): void } } };
    signUp(args: {
      email: string;
      password: string;
      options?: { data?: Record<string, unknown> };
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
  };
}

