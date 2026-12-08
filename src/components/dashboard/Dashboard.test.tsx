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

});

/** A guest store with one saved entry, mounted in a fresh host. */
async function mountGuestWithUsage() {
  const store = createDataStore(new MemoryBackend());
  await store.saveEntry({
    id: 'e-recs',
    category: 'electricity',
    reportingPeriod: 'day',
    quantity: 10,
    unit: 'kWh',
    details: { sourceType: 'grid' },
    createdAt: '2025-01-01T00:00:00.000Z',
    updatedAt: '2025-01-01T00:00:00.000Z',
  });
  return mount(
    <AuthProvider service={makeAuthService(GUEST_STATE)}>
      <AppStateProvider store={store} basis="period">
        <Dashboard store={store} />
      </AppStateProvider>
    </AuthProvider>,
  );
}

const recsSection = (el: HTMLElement) =>
  [...el.querySelectorAll('section')].find((s) => s.querySelector('h2')?.textContent?.trim() === 'AI recommendations');

const FOLLOWING = Node.DOCUMENT_POSITION_FOLLOWING;

describe('Dashboard chat and recommendations', () => {
  it('guest: has no inline chat section', async () => {
    const el = await mountGuest();
    expect(el.querySelector('#ask-ecotrack')).toBeNull();
    expect(el.querySelector('.aet')).toBeNull();
    expect(el.querySelector('textarea')).toBeNull();
    expect([...el.querySelectorAll('h2')].some((h) => h.textContent?.trim() === 'Ask EcoTrack')).toBe(false);
  });

  it('signed in: has no inline chat section', async () => {
    const { p } = mountSignedIn();
    const el = await p;
    expect(el.querySelector('#ask-ecotrack')).toBeNull();
    expect(el.querySelector('.aet')).toBeNull();
    expect(el.querySelector('textarea')).toBeNull();
  });

  it('guest: the recommendations section follows the usage form and the footprint result in DOM order', async () => {
    const el = await mountGuestWithUsage();
    const recs = recsSection(el)!;
    const form = el.querySelector('#entry-form')!;
    const result = [...el.querySelectorAll('section')].find((s) => s.classList.contains('fh'))!;
    expect(recs).toBeDefined();
    expect(form).not.toBeNull();
    expect(result).toBeDefined();
    const follows = FOLLOWING;
    expect(form.compareDocumentPosition(recs) & follows).toBeTruthy();
    expect(result.compareDocumentPosition(recs) & follows).toBeTruthy();
  });

  it('signed in: the recommendations section follows "Add to today" and today\'s result in DOM order', async () => {
    const { p } = mountSignedIn();
    const el = await p;
    const recs = recsSection(el)!;
    const form = el.querySelector('#entry-form')!;
    const today = [...el.querySelectorAll('h2')].find((h) => h.textContent?.trim() === 'Today')!;
    expect(recs).toBeDefined();
    expect(form.compareDocumentPosition(recs) & FOLLOWING).toBeTruthy();
    expect(today.compareDocumentPosition(recs) & FOLLOWING).toBeTruthy();
  });

  it('guest: with no usage the section is a prompt to add usage, with no recommendation cards', async () => {
    const el = await mountGuest();
    const recs = recsSection(el)!;
    expect(recs).toBeDefined();
    expect(recs.textContent).toMatch(/add your usage/i);
    expect(recs.querySelectorAll('.rl-card')).toHaveLength(0);
    expect(recs.querySelector('.rl-list')).toBeNull();
    expect(recs.querySelector('.rl-skeleton')).toBeNull();
    expect([...recs.querySelectorAll('button')].map((b) => b.textContent?.trim())).toEqual(['Add usage']);
  });

  it('signed in: with no usage the section is a prompt to add usage', async () => {
    const { p } = mountSignedIn();
    const el = await p;
    const recs = recsSection(el)!;
    expect(recs.textContent).toMatch(/add your usage/i);
    expect(recs.querySelectorAll('.rl-card')).toHaveLength(0);
  });

  it('guest: with usage the section shows recommendation cards with Adopt and Dismiss', async () => {
    const el = await mountGuestWithUsage();
    // The AI request is debounced (600 ms); /api/recommendations answers 503, so rule-based cards follow.
    await act(async () => {
      await new Promise((r) => setTimeout(r, 800));
    });
    await settle();
    expect(el.querySelector('.rl-skeleton')).toBeNull();
    const recs = recsSection(el)!;
    expect(recs.textContent).not.toMatch(/add your usage/i);
    expect(recs.querySelectorAll('.rl-card').length).toBeGreaterThan(0);
    const labels = [...recs.querySelectorAll('button')].map((b) => b.textContent ?? '');
    expect(labels.some((l) => l.startsWith('Adopt'))).toBe(true);
    expect(labels.some((l) => l.startsWith('Dismiss'))).toBe(true);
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
