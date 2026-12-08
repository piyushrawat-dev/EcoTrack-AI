// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';

// Guest mode with no Supabase: nothing here reaches the network.
vi.mock('./auth/supabaseClient', () => ({
  getAuthConfig: () => ({ url: null, anonKey: null, configured: false }),
  loadSupabaseClient: async () => null,
}));

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

if (!globalThis.IntersectionObserver) {
  globalThis.IntersectionObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof IntersectionObserver;
}

let root: Root | null = null;
let host: HTMLDivElement | null = null;

const settle = () =>
  act(async () => {
    for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0));
  });

async function mountAt(hash: string) {
  window.location.hash = hash;
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root!.render(<App />));
  await settle();
  return host;
}

const launcher = (el: HTMLElement) => el.querySelector<HTMLButtonElement>('button.aet-launcher');
const setValue = (field: HTMLTextAreaElement, value: string) => {
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!;
  setter.call(field, value);
  field.dispatchEvent(new Event('input', { bubbles: true }));
};

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/api/qna')) {
        return new Response(JSON.stringify({ answer: 'Mocked AI answer.' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ error: 'AI service not configured' }), {
        status: 503,
        headers: { 'Content-Type': 'application/json' },
      });
    }),
  );
});

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
  window.location.hash = '';
  vi.unstubAllGlobals();
});

describe('Floating chat icon', () => {
  it('is on the dashboard as one icon button named "Ask EcoTrack", with no inline chat', async () => {
    const el = await mountAt('#/app');
    const buttons = el.querySelectorAll('button.aet-launcher');
    expect(buttons).toHaveLength(1);
    expect(buttons[0]!.getAttribute('aria-label')).toBe('Ask EcoTrack');
    expect(buttons[0]!.getAttribute('aria-expanded')).toBe('false');
    expect(buttons[0]!.textContent?.trim()).toBe('');
    expect(el.querySelector('#ask-ecotrack')).toBeNull();
    expect(el.querySelector('.aet-panel')).toBeNull();
  });

  it('is on the home page', async () => {
    const el = await mountAt('#/');
    expect(launcher(el)).not.toBeNull();
  });

  it('is not on the sign-in screen', async () => {
    const el = await mountAt('#/sign-in');
    expect(launcher(el)).toBeNull();
  });

  it('has no "Ask EcoTrack" link in the navbar', async () => {
    const el = await mountAt('#/app');
    const links = [...el.querySelectorAll('nav[aria-label="Main"] a')].map((a) => a.textContent?.trim());
    expect(links).not.toContain('Ask EcoTrack');
  });

  it('opens the chat panel and sends a question to /api/qna', async () => {
    const el = await mountAt('#/app');
    await act(async () => {
      launcher(el)!.click();
    });
    await settle();
    const panel = el.querySelector('.aet-panel');
    expect(panel).not.toBeNull();
    expect(launcher(el)!.getAttribute('aria-expanded')).toBe('true');

    const textarea = panel!.querySelector('textarea')!;
    await act(async () => setValue(textarea, 'What is CO2e?'));
    await act(async () => {
      panel!.querySelector<HTMLButtonElement>('button[type="submit"]')!.click();
    });
    await settle();

    const qnaCalls = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls.filter(
      ([url]: unknown[]) => typeof url === 'string' && url.includes('/api/qna'),
    );
    expect(qnaCalls.length).toBeGreaterThan(0);
    const body = JSON.parse(qnaCalls[0]![1]!.body as string) as { messages: unknown };
    expect(Array.isArray(body.messages)).toBe(true);
    expect(el.querySelector('.aet-msg--assistant')?.textContent).toContain('Mocked AI answer.');
  });

  it('closes on Escape and returns focus to the icon', async () => {
    const el = await mountAt('#/app');
    await act(async () => {
      launcher(el)!.click();
    });
    await settle();
    const panel = el.querySelector('.aet-panel')!;
    await act(async () => {
      panel.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    await settle();
    expect(launcher(el)!.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(launcher(el));
  });
});
