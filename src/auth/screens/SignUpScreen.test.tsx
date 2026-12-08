// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../AuthContext';
import type { AuthService, AuthState } from '../types';
import { SignUpScreen } from './SignUpScreen';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLDivElement | null = null;

function service(signUp: AuthService['signUp']): AuthService {
  const state: AuthState = { mode: 'guest', configured: true };
  return {
    getState: () => state,
    subscribe: () => () => undefined,
    signUp,
    signIn: vi.fn(),
    signOut: vi.fn(),
    requestPasswordReset: vi.fn(),
    updatePassword: vi.fn(),
    dispose: vi.fn(),
  } as unknown as AuthService;
}

function mount(svc: AuthService) {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root!.render(<AuthProvider service={svc}><SignUpScreen /></AuthProvider>));
  return host;
}

function type(el: HTMLElement, name: string, value: string) {
  const input = el.querySelector<HTMLInputElement>(`input[name="${name}"]`)!;
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  act(() => {
    setter.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

const submit = (el: HTMLElement) =>
  act(async () => {
    el.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  });

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
});

describe('SignUpScreen name field', () => {
  it('has a labelled name input', () => {
    const el = mount(service(vi.fn()));
    const input = el.querySelector<HTMLInputElement>('input[name="name"]')!;
    const label = el.querySelector<HTMLLabelElement>(`label[for="${input.id}"]`);
    expect(label?.textContent).toBe('Name');
    expect(input.getAttribute('autocomplete')).toBe('name');
  });

  it('blocks submit with an accessible error when the name is empty or whitespace', async () => {
    const signUp = vi.fn();
    const el = mount(service(signUp));
    type(el, 'name', '   ');
    type(el, 'email', 'a@b.co');
    type(el, 'password', 'password1');
    type(el, 'passwordConfirmation', 'password1');
    await submit(el);
    const input = el.querySelector<HTMLInputElement>('input[name="name"]')!;
    expect(signUp).not.toHaveBeenCalled();
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(el.textContent).toContain('Enter your name.');
    expect(document.activeElement).toBe(input);
  });

  it('rejects a name longer than 80 characters', async () => {
    const signUp = vi.fn();
    const el = mount(service(signUp));
    type(el, 'name', 'x'.repeat(81));
    type(el, 'email', 'a@b.co');
    type(el, 'password', 'password1');
    type(el, 'passwordConfirmation', 'password1');
    await submit(el);
    expect(signUp).not.toHaveBeenCalled();
    expect(el.textContent).toContain('Use up to 80 characters');
  });

  it('passes the name to sign-up', async () => {
    const signUp = vi.fn(async () => ({ ok: true, message: 'ok' }));
    const el = mount(service(signUp));
    type(el, 'name', 'Ann Lee');
    type(el, 'email', 'a@b.co');
    type(el, 'password', 'password1');
    type(el, 'passwordConfirmation', 'password1');
    await submit(el);
    expect(signUp).toHaveBeenCalledWith('a@b.co', 'password1', 'password1', 'Ann Lee');
  });
});
