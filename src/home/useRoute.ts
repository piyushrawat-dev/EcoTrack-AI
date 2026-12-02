import { useEffect, useState } from 'react';

export type Route =
  | 'home'
  | 'app'
  | 'sign-in'
  | 'sign-up'
  | 'reset-password'
  | 'update-password'
  | 'account'
  | 'sync-status';

/** Links to the screens. Hash based, so it works on any static host without server rewrites. */
export const HOME_HREF = '#/';
export const APP_HREF = '#/app';
export const SIGN_IN_HREF = '#/sign-in';
export const SIGN_UP_HREF = '#/sign-up';
export const RESET_PASSWORD_HREF = '#/reset-password';
export const ACCOUNT_HREF = '#/account';
export const SYNC_STATUS_HREF = '#/sync-status';

const AUTH_ROUTES: readonly Route[] = ['sign-in', 'sign-up', 'reset-password', 'update-password', 'account', 'sync-status'];

/**
 * Maps a location hash to a route. Returns null for in-page anchors such as
 * `#entry-form` or `#main-content`, which must not change the current screen.
 * A query string after the path (`#/sign-in?redirect=%2Faccount`) is ignored here.
 */
export function routeFromHash(hash: string): Route | null {
  if (hash === '' || hash === '#' || hash === '#/') return 'home';
  if (hash === '#/app') return 'app';
  const path = hash.split('?')[0]?.replace(/^#\//, '') ?? '';
  return (AUTH_ROUTES as readonly string[]).includes(path) ? (path as Route) : null;
}

/** The raw `redirect` query value of a hash like `#/sign-in?redirect=%2Faccount`, or null. */
export function redirectParamFromHash(hash: string): string | null {
  const q = hash.split('?')[1];
  if (!q) return null;
  return new URLSearchParams(q).get('redirect');
}

/** Current route, kept in sync with the URL hash. Defaults to the home page. */
export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(() => routeFromHash(window.location.hash) ?? 'home');
  useEffect(() => {
    const onChange = () => {
      const next = routeFromHash(window.location.hash);
      if (next === null) return;
      setRoute(next);
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return route;
}

/** Re-renders when the hash changes; used to read the redirect parameter. */
export function useHash(): string {
  const [hash, setHash] = useState(() => window.location.hash);
  useEffect(() => {
    const onChange = () => setHash(window.location.hash);
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return hash;
}
