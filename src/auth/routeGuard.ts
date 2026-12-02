import { sanitizeRedirectTarget } from './validation';
import type { AuthState } from './types';
import type { Route } from '../home/useRoute';

export const PROTECTED_ROUTES: readonly Route[] = ['account', 'sync-status'];

export type RouteDecision =
  | { kind: 'render' }
  | { kind: 'loading' }
  | { kind: 'redirect'; hash: string };

/** Maps an in-app path such as `/account` to its hash route. Unknown paths go to the dashboard. */
export function hashForPath(path: string): string {
  const clean = sanitizeRedirectTarget(path);
  const name = clean.split(/[?#]/)[0]!.replace(/^\//, '');
  if (name === 'account' || name === 'sync-status') return `#/${name}`;
  return '#/app';
}

/** Decides what a route may show for the current auth state. Pure, so it is easy to test. */
export function resolveRoute(route: Route, auth: AuthState, redirectParam: string | null): RouteDecision {
  if (route === 'home' || route === 'app') return { kind: 'render' };
  if (auth.mode === 'restoring') return { kind: 'loading' };
  if (PROTECTED_ROUTES.includes(route) && auth.mode !== 'signedIn') {
    return { kind: 'redirect', hash: `#/sign-in?redirect=${encodeURIComponent(sanitizeRedirectTarget(`/${route}`))}` };
  }
  if ((route === 'sign-in' || route === 'sign-up') && auth.mode === 'signedIn') {
    return { kind: 'redirect', hash: redirectParam ? hashForPath(redirectParam) : '#/app' };
  }
  return { kind: 'render' };
}
