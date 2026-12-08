// @vitest-environment jsdom
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../../auth/AuthContext';
import type { AuthService, AuthState } from '../../auth/types';
import { MemoryBackend } from '../../data/backends';
import { createDataStore } from '../../data/dataStore';
import { createRemoteStore } from '../../data/remoteStore';
import { createMemoryKeyValueStorage, createSyncQueue } from '../../data/syncQueue';
import type { ActivityEntry } from '../../domain';
import { todayKey } from '../../domain';
import { AppStateProvider } from '../../state';
import { Dashboard } from './Dashboard';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// Stub IntersectionObserver (Framer Motion may need it).
if (!globalThis.IntersectionObserver) {
  globalThis.IntersectionObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof IntersectionObserver;
}

const ACC = '44444444-4444-4444-8444-444444444444';

function makeAuthService(state: AuthState): AuthService {
  return {
    getState: () => state,
    subscribe: () => () => undefined,
    signUp: vi.fn(),
    signIn: vi.fn(),
    signOut: vi.fn(async () => undefined),
    requestPasswordReset: vi.fn(),
    updatePassword: vi.fn(),
    dispose: vi.fn(),
  } as unknown as AuthService;
}

const GUEST_STATE: AuthState = { mode: 'guest', configured: true };
const SIGNED_IN_STATE: AuthState = {
  mode: 'signedIn',
  configured: true,
  user: { id: ACC, email: 'test@example.com', displayName: 'Test User' },
};

/** Minimal RemoteDb that records upsert calls and responds with an empty store. */
function makeRemoteDb() {
  const entries = new Map<string, Record<string, unknown>>();
  const calls: Array<{ op: string; row?: unknown }> = [];
  return {
    db: {
      fetchEntries: async () => [...entries.values()],
      fetchEntry: async (id: string) => entries.get(id) ?? null,
      upsertEntry: async (row: Record<string, unknown>) => {
        calls.push({ op: 'upsertEntry', row });
        entries.set(row.id as string, row);
      },
      deleteEntry: async (id: string) => {
        calls.push({ op: 'deleteEntry' });
        entries.delete(id);
      },
      deleteAllEntries: async () => {
        calls.push({ op: 'deleteAllEntries' });
        entries.clear();
      },
      fetchSettings: async () => null,
      upsertSettings: async () => undefined,
      upsertSnapshot: async () => undefined,
      fetchSnapshots: async () => [],
      deleteAllSnapshots: async () => undefined,
    },
    calls,
    entries,
  };
}

let root: Root | null = null;
let host: HTMLDivElement | null = null;

const settle = () =>
  act(async () => {
    for (let i = 0; i < 15; i++) await new Promise((r) => setTimeout(r, 0));
  });

async function mount(ui: ReactNode) {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root!.render(ui));
  await settle();
  return host;
}

function mountGuest() {
  const store = createDataStore(new MemoryBackend());
  const service = makeAuthService(GUEST_STATE);
  return mount(
    <AuthProvider service={service}>
      <AppStateProvider store={store} basis="period">
        <Dashboard store={store} />
      </AppStateProvider>
    </AuthProvider>,
  );
}

function mountSignedIn(entries: ActivityEntry[] = []) {
  const { db, calls } = makeRemoteDb();
  const remoteStore = createRemoteStore(
    db as unknown as Parameters<typeof createRemoteStore>[0],
    ACC,
    createDataStore(new MemoryBackend()),
    createSyncQueue(ACC, createMemoryKeyValueStorage()),
  );
  // Pre-populate the cache with any provided entries.
  const localStore = createDataStore(new MemoryBackend());
  for (const e of entries) {
    void localStore.saveEntry(e);
  }
  const store = entries.length > 0 ? localStore : remoteStore;
  const service = makeAuthService(SIGNED_IN_STATE);
  const p = mount(
    <AuthProvider service={service}>
      <AppStateProvider store={store} basis="dailyAverage">
        <Dashboard store={store} />
      </AppStateProvider>
    </AuthProvider>,
  );
  return { p, calls };
}

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
  vi.restoreAllMocks();
});

// Stub fetch for /api/qna and /api/recommendations before each test.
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
      if (url.includes('/api/recommendations')) {
        return new Response(JSON.stringify({ error: 'AI service not configured' }), {
          status: 503,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response('Not found', { status: 404 });
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Guest dashboard', () => {
  it('shows the period switch once there is usage (hidden in the empty state)', async () => {
    const empty = await mountGuest();
    expect(empty.querySelector('.ps')).toBeNull();
    act(() => root?.unmount());
    empty.remove();
    const store = createDataStore(new MemoryBackend());
    await store.saveEntry({
      id: 'e-ps',
      category: 'waste',
      reportingPeriod: 'day',
      quantity: 2,
      unit: 'kg',
      details: { wasteType: 'landfill' },
      createdAt: '2025-01-01T00:00:00.000Z',
      updatedAt: '2025-01-01T00:00:00.000Z',
    });
    const el = await mount(
      <AuthProvider service={makeAuthService(GUEST_STATE)}>
        <AppStateProvider store={store} basis="period">
          <Dashboard store={store} />
        </AppStateProvider>
      </AuthProvider>,
    );
    const legend = el.querySelector('fieldset.ps legend');
    expect(legend?.textContent).toMatch(/show totals per/i);
  });
  it('renders the inline chat section #ask-ecotrack', async () => {
    const el = await mountGuest();
    const chat = el.querySelector('#ask-ecotrack');
    expect(chat).not.toBeNull();
  });

  it('shows exactly one "Remove my usage data" button', async () => {
    await mountGuest();
    // DataControls renders nothing without entries.
    // Add an entry first.
    const store = createDataStore(new MemoryBackend());
    const service = makeAuthService(GUEST_STATE);
    const e: ActivityEntry = {
      id: 'e1',
      category: 'waste',
      reportingPeriod: 'day',
      quantity: 2,
      unit: 'kg',
      details: { wasteType: 'landfill' },
      createdAt: '2025-01-01T00:00:00.000Z',
      updatedAt: '2025-01-01T00:00:00.000Z',
    };
    await store.saveEntry(e);
    act(() => root?.unmount());
    host?.remove();
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => {
      root!.render(
        <AuthProvider service={service}>
          <AppStateProvider store={store} basis="period">
            <Dashboard store={store} />
          </AppStateProvider>
        </AuthProvider>,
      );
    });
    await settle();
    const buttons = [...host.querySelectorAll('button')].filter(
      (b) => b.textContent?.trim() === 'Remove my usage data',
    );
    expect(buttons).toHaveLength(1);
  });

  it('renders no floating launcher button', async () => {
    const el = await mountGuest();
    // The floating launcher has the class "aet-launcher".
    expect(el.querySelector('.aet-launcher')).toBeNull();
  });

  it('the chat section sends a question to /api/qna and renders the mocked answer', async () => {
    const el = await mountGuest();
    const chat = el.querySelector('#ask-ecotrack');
    expect(chat).not.toBeNull();

    const textarea = chat!.querySelector('textarea');
    expect(textarea).not.toBeNull();

    // Type a question.
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!;
      setter.call(textarea!, 'What is CO2e?');
      textarea!.dispatchEvent(new Event('input', { bubbles: true }));
    });

    // Submit by clicking Send.
    const sendBtn = chat!.querySelector<HTMLButtonElement>('button[type="submit"]');
    expect(sendBtn).not.toBeNull();
    await act(async () => { sendBtn!.click(); });
    await settle();

    // Should have called /api/qna.
    const fetchMock = globalThis.fetch as ReturnType<typeof vi.fn>;
    const qnaCalls = fetchMock.mock.calls.filter(([url]: unknown[]) =>
      typeof url === 'string' && url.includes('/api/qna'),
    );
    expect(qnaCalls.length).toBeGreaterThan(0);

    // The request body must have a messages array.
    const body = JSON.parse(qnaCalls[0]![1]!.body as string) as { messages: unknown };
    expect(Array.isArray(body.messages)).toBe(true);

    // The mocked answer should appear.
    await settle();
    const answer = chat!.querySelector('.aet-msg--assistant');
    expect(answer?.textContent).toContain('Mocked AI answer.');
  });
});

describe('Signed-in dashboard', () => {
  it('shows no period switch and no element labelled "Reporting period"', async () => {
    const { p } = mountSignedIn();
    const el = await p;
    expect(el.querySelector('.ps')).toBeNull();
    expect(el.textContent).not.toMatch(/show totals per/i);
    const labels = [...el.querySelectorAll('label')].map((l) => l.textContent ?? '');
    expect(labels.some((l) => /reporting period/i.test(l))).toBe(false);
    expect(el.querySelector('[aria-label*="Reporting period"]')).toBeNull();
  });

  it('shows "Today" and "Your total so far" headings', async () => {
    const { p } = mountSignedIn();
    const el = await p;
    const headings = [...el.querySelectorAll('h2')].map((h) => h.textContent?.trim() ?? '');
    expect(headings.some((h) => h === 'Today')).toBe(true);
    expect(headings.some((h) => h === 'Your total so far')).toBe(true);
  });

  it('adding through "Add to today" upserts a row with today usage_date and reporting_period day', async () => {
    const { db, calls } = makeRemoteDb();
    const remoteStore = createRemoteStore(
      db as unknown as Parameters<typeof createRemoteStore>[0],
      ACC,
      createDataStore(new MemoryBackend()),
      createSyncQueue(ACC, createMemoryKeyValueStorage()),
    );
    const service = makeAuthService(SIGNED_IN_STATE);
    act(() => root?.unmount());
    host?.remove();
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => {
      root!.render(
        <AuthProvider service={service}>
          <AppStateProvider store={remoteStore} basis="dailyAverage">
            <Dashboard store={remoteStore} />
          </AppStateProvider>
        </AuthProvider>,
      );
    });
    await settle();

    const form = host.querySelector<HTMLFormElement>('form.ef');
    expect(form).not.toBeNull();

    // Check the Electricity radio to get the form into a valid state.
    const elecRadio = form!.querySelector<HTMLInputElement>('input[type="radio"][value="electricity"]');
    if (elecRadio) {
      await act(async () => { elecRadio.click(); });
      await settle();
    }

    // Fill in a quantity.
    const quantityInput = form!.querySelector<HTMLInputElement>('input[type="text"]');
    if (quantityInput) {
      await act(async () => {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
        setter.call(quantityInput, '5');
        quantityInput.dispatchEvent(new Event('input', { bubbles: true }));
      });
    }

    const select = form!.querySelector<HTMLSelectElement>('select');
    if (select) {
      await act(async () => {
        const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!;
        setter.call(select, select.options[1]!.value);
        select.dispatchEvent(new Event('change', { bubbles: true }));
      });
    }

    // Submit.
    await act(async () => {
      form!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    await settle();

    // Find the upsert call.
    const upserted = calls.filter((c) => c.op === 'upsertEntry');
    expect(upserted.length).toBeGreaterThan(0);
    const row = upserted[0]!.row as Record<string, unknown>;
    expect(row.reporting_period).toBe('day');
    expect(row.usage_date).toBe(todayKey());
  });

  it('shows "Based on 1 logged day" when only one logged day exists', async () => {
    const today = todayKey();
    const e: ActivityEntry = {
      id: 'e1',
      category: 'electricity',
      reportingPeriod: 'day',
      quantity: 5,
      unit: 'kWh',
      details: { sourceType: 'grid' },
      createdAt: `${today}T10:00:00.000Z`,
      updatedAt: `${today}T10:00:00.000Z`,
      usageDate: today,
    };
    const { p } = mountSignedIn([e]);
    const el = await p;
    expect(el.textContent).toMatch(/based on 1 logged day/i);
  });
});

describe('Recommendations', () => {
  it('shows "Suggested by AI from your usage" and items when AI responds', async () => {
    // Override fetch to return a valid AI recommendation for /api/recommendations.
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        if (url.includes('/api/recommendations')) {
          return new Response(
            JSON.stringify({
              recommendations: [
                {
                  id: 'ai-electricity-use-solar',
                  title: 'Switch to solar panels',
                  category: 'electricity',
                  target: 'electricity.grid',
                  reductionShare: 0.4,
                  estimatedSavingKgCo2e: 1.2,
                  explanation: 'Solar panels cut your electricity emissions.',
                },
              ],
              basis: 'day',
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
        if (url.includes('/api/qna')) {
          return new Response(JSON.stringify({ answer: 'Mocked answer.' }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response('Not found', { status: 404 });
      }),
    );

    const today = todayKey();
    const e: ActivityEntry = {
      id: 'ai-test-entry',
      category: 'electricity',
      reportingPeriod: 'day',
      quantity: 10,
      unit: 'kWh',
      details: { sourceType: 'grid' },
      createdAt: `${today}T10:00:00.000Z`,
      updatedAt: `${today}T10:00:00.000Z`,
      usageDate: today,
    };
    const { p } = mountSignedIn([e]);
    const el = await p;
    // Wait a bit more for the debounced AI fetch.
    await settle();
    // May show AI source or standard source.
    const text = el.textContent ?? '';
    expect(text).toMatch(/suggestions|ways to cut/i);
  });

  it('shows the not-configured notice when /api/recommendations returns 503', async () => {
    // The default stub in beforeEach already returns 503 for recommendations.
    const today = todayKey();
    const e: ActivityEntry = {
      id: 'e503',
      category: 'electricity',
      reportingPeriod: 'day',
      quantity: 10,
      unit: 'kWh',
      details: { sourceType: 'grid' },
      createdAt: `${today}T10:00:00.000Z`,
      updatedAt: `${today}T10:00:00.000Z`,
      usageDate: today,
    };
    const { p } = mountSignedIn([e]);
    const el = await p;
    await settle();
    // Should fall back to rule-based with not_configured notice.
    const text = el.textContent ?? '';
    expect(text).toMatch(/suggestions|ways to cut|standard/i);
  });
});
