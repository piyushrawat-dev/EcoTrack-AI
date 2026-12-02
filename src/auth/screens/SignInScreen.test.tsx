// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../AuthContext';
import type { AuthService, AuthState } from '../types';
import { SignInScreen } from './SignInScreen';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLDivElement | null = null;

function service(signIn: AuthService['signIn']): AuthService {
  const state: AuthState = { mode: 'guest', configured: true };
  return {
    getState: () => state,
    subscribe: () => () => undefined,
    signUp: vi.fn(),
    signIn,
    signOut: vi.fn(),
    requestPasswordReset: vi.fn(),
    updatePassword: vi.fn(),
    resendConfirmationEmail: vi.fn(),
    dispose: vi.fn(),
  } as unknown as AuthService;
}

function mount(svc: AuthService) {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root!.render(<AuthProvider service={svc}><SignInScreen /></AuthProvider>));
  return host;
}

function type(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  act(() => {
    setter.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
});

describe('SignInScreen', () => {
  it('blocks submit on an invalid email and focuses the field', () => {
    const signIn = vi.fn();
    const el = mount(service(signIn));
    const email = el.querySelector<HTMLInputElement>('input[name="email"]')!;
    type(email, 'nope');
    act(() => el.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
    expect(signIn).not.toHaveBeenCalled();
    expect(email.getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(email);
    expect(el.querySelectorAll('h1')).toHaveLength(1);
  });

  it('keeps the email after a network error and shows the message', async () => {
    const signIn = vi.fn(async () => ({ ok: false, error: { code: 'network' as const, message: 'Could not reach the server.' } }));
    const el = mount(service(signIn));
    const email = el.querySelector<HTMLInputElement>('input[name="email"]')!;
    type(email, 'a@b.co');
    type(el.querySelector<HTMLInputElement>('input[name="password"]')!, 'password1');
    await act(async () => {
      el.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    expect(signIn).toHaveBeenCalledWith('a@b.co', 'password1');
    expect(email.value).toBe('a@b.co');
    expect(el.querySelector('[role="alert"]')!.textContent).toContain('Could not reach');
  });
});
