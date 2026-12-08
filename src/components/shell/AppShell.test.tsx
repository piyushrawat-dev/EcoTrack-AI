// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppShell } from './AppShell';
import { focusChat, requestFocus } from './focusRequest';

vi.mock('./focusRequest', () => ({
  requestFocus: vi.fn(),
  takeFocusRequest: vi.fn(() => null),
  focusChat: vi.fn(() => true),
}));

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLDivElement | null = null;

function mount(hash: string) {
  window.location.hash = hash;
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  act(() =>
    root!.render(
      <AppShell headerControls={<button type="button">Theme</button>}>
        <p>Page content</p>
      </AppShell>,
    ),
  );
  return host;
}

const menuButton = (el: HTMLElement) =>
  [...el.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Menu')!;

const link = (el: HTMLElement, name: string) =>
  [...el.querySelectorAll<HTMLAnchorElement>('nav[aria-label="Main"] a')].find((a) => a.textContent?.trim() === name);

const click = (target: HTMLElement) =>
  act(() => {
    target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  });

beforeEach(() => {
  vi.mocked(requestFocus).mockClear();
  vi.mocked(focusChat).mockClear();
});

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
  window.location.hash = '';
});

describe('AppShell navbar', () => {
  it('toggles aria-expanded on the Menu button and points it at the menu', () => {
    const el = mount('#/app');
    const btn = menuButton(el);
    expect(btn.getAttribute('aria-expanded')).toBe('false');
    expect(document.getElementById(btn.getAttribute('aria-controls')!)).not.toBeNull();
    click(btn);
    expect(btn.getAttribute('aria-expanded')).toBe('true');
    click(btn);
    expect(btn.getAttribute('aria-expanded')).toBe('false');
  });

  it('closes on Escape and returns focus to the Menu button', () => {
    const el = mount('#/app');
    const btn = menuButton(el);
    click(btn);
    link(el, 'Home')!.focus();
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(btn.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(btn);
  });

  it('closes on a pointerdown outside the bar, but not inside the menu', () => {
    const el = mount('#/app');
    const btn = menuButton(el);
    click(btn);
    act(() => {
      link(el, 'Home')!.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    });
    expect(btn.getAttribute('aria-expanded')).toBe('true');
    act(() => {
      el.querySelector('main')!.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    });
    expect(btn.getAttribute('aria-expanded')).toBe('false');
  });

  it('marks the Dashboard link as the current page on #/app', () => {
    const el = mount('#/app');
    expect(link(el, 'Dashboard')!.getAttribute('aria-current')).toBe('page');
    expect(link(el, 'Ask EcoTrack')!.hasAttribute('aria-current')).toBe(false);
  });

  it('has no "On this page" navigation', () => {
    const el = mount('#/app');
    expect(el.querySelector('nav[aria-label="On this page"]')).toBeNull();
    expect(el.textContent).not.toContain('On this page');
  });

  it('Ask EcoTrack requests chat focus when clicked from another route', () => {
    const el = mount('#/account');
    const ask = link(el, 'Ask EcoTrack')!;
    expect(ask.getAttribute('href')).toBe('#/app');
    click(ask);
    expect(requestFocus).toHaveBeenCalledWith('chat');
    expect(focusChat).not.toHaveBeenCalled();
  });

  it('Ask EcoTrack focuses the chat in place on the dashboard and closes the menu', () => {
    const el = mount('#/app');
    const btn = menuButton(el);
    click(btn);
    const event = new MouseEvent('click', { bubbles: true, cancelable: true });
    act(() => {
      link(el, 'Ask EcoTrack')!.dispatchEvent(event);
    });
    expect(event.defaultPrevented).toBe(true);
    expect(focusChat).toHaveBeenCalledTimes(1);
    expect(requestFocus).not.toHaveBeenCalled();
    expect(btn.getAttribute('aria-expanded')).toBe('false');
  });
});
