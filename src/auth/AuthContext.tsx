import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { createAuthService } from './authService';
import { getAuthConfig, loadSupabaseClient, type SupabaseClientLike } from './supabaseClient';
import type { AuthService, AuthState } from './types';
import { redirectParamFromHash, routeFromHash, useHash, type Route } from '../home/useRoute';
import { resolveRoute } from './routeGuard';

export interface AuthContextValue {
  service: AuthService;
  state: AuthState;
  /** The raw client, for the data layer. Null in guest mode. */
  client: SupabaseClientLike | null;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export interface AuthProviderProps {
  children: ReactNode;
  /** Injected in tests; otherwise the client is loaded from env config. */
  service?: AuthService;
}

export function AuthProvider({ children, service: injected }: AuthProviderProps) {
  const configured = useMemo(() => getAuthConfig().configured, []);
  const guestService = useMemo(() => createAuthService(null), []);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loaded, setLoaded] = useState<{ service: AuthService; client: SupabaseClientLike } | null>(null);

  useEffect(() => {
    if (injected || !configured) return;
    let cancelled = false;
    let created: AuthService | null = null;
    void loadSupabaseClient().then(
      (client) => {
        if (cancelled) return;
        if (!client) {
          setLoadFailed(true);
          return;
        }
        created = createAuthService(client);
        setLoaded({ service: created, client });
      },
      () => {
        // The library could not be loaded (offline, blocked chunk). Guests must still be able to work.
        if (!cancelled) setLoadFailed(true);
      },
    );
    return () => {
      cancelled = true;
      created?.dispose();
    };
  }, [injected, configured]);

  const service = injected ?? loaded?.service ?? guestService;
  const [state, setState] = useState<AuthState>(() =>
    injected ? injected.getState() : configured ? { mode: 'restoring', configured: true } : guestService.getState(),
  );

  useEffect(() => {
    if (!injected && configured && !loaded) {
      setState(loadFailed ? { mode: 'guest', configured: true } : { mode: 'restoring', configured: true });
      return;
    }
    setState(service.getState());
    return service.subscribe(setState);
  }, [service, injected, configured, loaded, loadFailed]);

  const value = useMemo<AuthContextValue>(
    () => ({ service, state, client: loaded?.client ?? null }),
    [service, state, loaded],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within an AuthProvider');
  return ctx;
}

export interface ProtectedRouteProps {
  route: Route;
  children: ReactNode;
  loading?: ReactNode;
}

/** Renders children only when the route guard allows it; otherwise redirects or shows loading. */
export function ProtectedRoute({ route, children, loading }: ProtectedRouteProps) {
  const { state } = useAuth();
  const hash = useHash();
  const decision = resolveRoute(route, state, redirectParamFromHash(hash));
  useEffect(() => {
    if (decision.kind === 'redirect' && routeFromHash(window.location.hash) !== null) {
      window.location.hash = decision.hash;
    }
  }, [decision]);
  if (decision.kind === 'loading') return <>{loading ?? <p role="status">Checking your session…</p>}</>;
  if (decision.kind === 'redirect') return null;
  return <>{children}</>;
}
