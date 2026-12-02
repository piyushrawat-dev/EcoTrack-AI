import { describe, expect, it } from 'vitest';
import { redirectParamFromHash, routeFromHash } from '../home/useRoute';
import { hashForPath, resolveRoute } from './routeGuard';
import type { AuthState } from './types';

const guest: AuthState = { mode: 'guest', configured: true };
const restoring: AuthState = { mode: 'restoring', configured: true };
const signedIn: AuthState = { mode: 'signedIn', configured: true, user: { id: 'u', email: 'a@b.co' } };

describe('resolveRoute', () => {
  it('redirects guests from protected routes to sign-in with a sanitized redirect', () => {
    expect(resolveRoute('account', guest, null)).toEqual({ kind: 'redirect', hash: '#/sign-in?redirect=%2Faccount' });
    expect(resolveRoute('sync-status', guest, null)).toEqual({ kind: 'redirect', hash: '#/sign-in?redirect=%2Fsync-status' });
  });
  it('shows loading while restoring, never the guest redirect', () => {
    expect(resolveRoute('account', restoring, null)).toEqual({ kind: 'loading' });
  });
  it('renders protected routes when signed in', () => {
    expect(resolveRoute('account', signedIn, null)).toEqual({ kind: 'render' });
  });
  it('sends signed-in users away from sign-in and sign-up, honoring a safe redirect', () => {
    expect(resolveRoute('sign-in', signedIn, null)).toEqual({ kind: 'redirect', hash: '#/app' });
    expect(resolveRoute('sign-up', signedIn, '/account')).toEqual({ kind: 'redirect', hash: '#/account' });
    expect(resolveRoute('sign-in', signedIn, '//evil.com')).toEqual({ kind: 'redirect', hash: '#/app' });
  });
  it('keeps home and app public in every state', () => {
    for (const s of [guest, restoring, signedIn]) {
      expect(resolveRoute('home', s, null).kind).toBe('render');
      expect(resolveRoute('app', s, null).kind).toBe('render');
    }
  });
  it('maps paths to hashes', () => {
    expect(hashForPath('/account')).toBe('#/account');
    expect(hashForPath('https://evil.com')).toBe('#/app');
  });
});

describe('routeFromHash', () => {
  it('keeps existing routes and anchors unchanged', () => {
    expect(routeFromHash('')).toBe('home');
    expect(routeFromHash('#/')).toBe('home');
    expect(routeFromHash('#/app')).toBe('app');
    expect(routeFromHash('#entry-form')).toBeNull();
  });
  it('parses auth routes and the redirect parameter', () => {
    expect(routeFromHash('#/sign-in?redirect=%2Faccount')).toBe('sign-in');
    expect(routeFromHash('#/account')).toBe('account');
    expect(redirectParamFromHash('#/sign-in?redirect=%2Faccount')).toBe('/account');
    expect(redirectParamFromHash('#/sign-in')).toBeNull();
  });
});
