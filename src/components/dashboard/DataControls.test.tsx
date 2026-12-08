// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../../auth/AuthContext';
import type { AuthService, AuthState } from '../../auth/types';
import { MemoryBackend } from '../../data/backends';
import { DEFAULT_SETTINGS, createDataStore, type DataStore, type UserSettings } from '../../data/dataStore';
import { buildSnapshot, snapshotToRow, type SnapshotRow } from '../../data/footprintSnapshot';
import {
  createRemoteStore,
  entryToRow,
  settingsToRow,
  type EntryRow,
  type RemoteDb,
  type SettingsRow,
} from '../../data/remoteStore';
import { createMemoryKeyValueStorage, createSyncQueue } from '../../data/syncQueue';
import type { ActivityEntry } from '../../domain';
import { AppStateProvider } from '../../state';
import { DataControls } from './DataControls';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const ACC = '33333333-3333-4333-8333-333333333333';
const AT = '2025-03-05T10:00:00.000Z';
const SIGNED_IN_SENTENCE = "This removes all usage you have entered from your account. This can't be undone.";
const GUEST_SENTENCE = "This removes all usage you have entered on this device. This can't be undone.";

const entry = (id: string, usageDate = '2025-03-05'): ActivityEntry => ({
  id,
  category: 'waste',
  reportingPeriod: 'day',
  quantity: 2,
  unit: 'kg',
  details: { wasteType: 'landfill' },
  createdAt: AT,
  updatedAt: AT,
  usageDate,
});

let root: Root | null = null;
let host: HTMLDivElement | null = null;

function authService(state: AuthState) {
  const signOut = vi.fn(async () => undefined);
  const service = {
    getState: () => state,
    subscribe: () => () => undefined,
    signUp: vi.fn(),
    signIn: vi.fn(),
    signOut,
    requestPasswordReset: vi.fn(),
    updatePassword: vi.fn(),
    dispose: vi.fn(),
  } as unknown as AuthService;
  return { service, signOut };
}

const GUEST: AuthState = { mode: 'guest', configured: true };
const SIGNED_IN: AuthState = {
  mode: 'signedIn',
  configured: true,
  user: { id: ACC, email: 'asha.verma@example.com', displayName: 'Asha Verma' },
};

/** Lets the store promises and the React updates they cause settle. */
const settle = () =>
  act(async () => {
    for (let i = 0; i < 10; i += 1) await new Promise((resolve) => setTimeout(resolve, 0));
  });

async function mount(service: AuthService, store: DataStore) {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => {
    root!.render(
      <AuthProvider service={service}>
        <AppStateProvider store={store}>
          <DataControls store={store} />
        </AppStateProvider>
      </AuthProvider>,
    );
  });
  await settle();
  return host;
}

const buttonNamed = (el: HTMLElement, name: string) =>
  [...el.querySelectorAll('button')].find((b) => b.textContent?.trim() === name) ?? null;

async function click(target: HTMLElement | null) {
  expect(target).not.toBeNull();
  await act(async () => target!.click());
  await settle();
}

function dialogParts(el: HTMLElement) {
  const dialog = el.querySelector<HTMLElement>('[role="alertdialog"]');
  if (!dialog) return null;
  return {
    dialog,
    title: document.getElementById(dialog.getAttribute('aria-labelledby')!)?.textContent,
    description: document.getElementById(dialog.getAttribute('aria-describedby')!)?.textContent,
  };
}

/** No export, backup, import or delete-all control is left, and there is no file picker. */
function expectNoOldDataControls(el: HTMLElement) {
  const names = [...el.querySelectorAll('button, a, [role="button"], input')].map((node) =>
    `${node.textContent ?? ''} ${node.getAttribute('aria-label') ?? ''}`.trim(),
  );
  for (const name of names) {
    expect(name).not.toMatch(/export csv|export backup|import backup|delete all data/i);
  }
  expect(el.querySelectorAll('input[type="file"]')).toHaveLength(0);
}

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
});

describe('DataControls as a guest', () => {
  async function guestWith(count: number) {
    const store = createDataStore(new MemoryBackend());
    for (let i = 0; i < count; i += 1) await store.saveEntry(entry(`e${i}`));
    const settings: UserSettings = { ...DEFAULT_SETTINGS, colorScheme: 'dark', dismissedRecommendationIds: ['rec.waste.cut-10'] };
    await store.saveSettings(settings);
    const el = await mount(authService(GUEST).service, store);
    return { store, settings, el };
  }

  it('Cancel and Escape keep every entry and return focus to the trigger', async () => {
    const { store, el } = await guestWith(3);
    expectNoOldDataControls(el);
    expect(el.textContent).toContain('Remove the usage you have entered on this device. Your settings stay.');

    await click(buttonNamed(el, 'Remove my usage data'));
    const parts = dialogParts(el)!;
    expect(parts.title).toBe('Remove 3 entries?');
    expect(parts.description).toBe(GUEST_SENTENCE);
    expect(document.activeElement).toBe(buttonNamed(el, 'Cancel'));
    expectNoOldDataControls(el);

    await click(buttonNamed(el, 'Cancel'));
    expect(dialogParts(el)).toBeNull();
    expect(document.activeElement).toBe(buttonNamed(el, 'Remove my usage data'));
    expect(await store.getEntries()).toHaveLength(3);

    await click(buttonNamed(el, 'Remove my usage data'));
    await act(async () => {
      document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    await settle();
    expect(dialogParts(el)).toBeNull();
    expect(document.activeElement).toBe(buttonNamed(el, 'Remove my usage data'));
    expect(await store.getEntries()).toHaveLength(3);
  });

  it('confirming removes every entry, keeps the settings and moves focus to the result', async () => {
    const { store, settings, el } = await guestWith(3);
    await click(buttonNamed(el, 'Remove my usage data'));
    await click(buttonNamed(el, 'Remove 3 entries'));

    expect(await store.getEntries()).toEqual([]);
    expect(await store.getSettings()).toEqual(settings);
    const result = el.querySelector<HTMLElement>('[role="status"]');
    expect(result?.textContent).toBe('Removed 3 entries.');
    expect(document.activeElement).toBe(result);
    expect(dialogParts(el)).toBeNull();
    expect(buttonNamed(el, 'Remove my usage data')).toBeNull();
  });

  it('says "entry" for one and renders nothing without entries', async () => {
    const one = await guestWith(1);
    await click(buttonNamed(one.el, 'Remove my usage data'));
    expect(dialogParts(one.el)!.title).toBe('Remove 1 entry?');
    expect(buttonNamed(one.el, 'Remove 1 entry')).not.toBeNull();
    act(() => root?.unmount());
    host?.remove();

    const none = await guestWith(0);
    expect(none.el.querySelector('section')).toBeNull();
    expect(buttonNamed(none.el, 'Remove my usage data')).toBeNull();
  });
});

describe('DataControls signed in', () => {
  function accountDb(seed: ActivityEntry[], settings: SettingsRow, snapshots: SnapshotRow[]) {
    const rows = new Map<string, EntryRow>(seed.map((e) => [e.id, entryToRow(e, ACC)]));
    const snapshotRows = new Map(snapshots.map((s) => [s.snapshot_date, s]));
    const state = { settings: settings as SettingsRow | null };
    const calls: string[] = [];
    const db: RemoteDb = {
      fetchEntries: async () => (calls.push('fetchEntries'), [...rows.values()]),
      fetchEntry: async (id) => (calls.push('fetchEntry'), rows.get(id) ?? null),
      upsertEntry: async (row) => {
        calls.push('upsertEntry');
        rows.set(row.id, row);
      },
      deleteEntry: async (id) => {
        calls.push('deleteEntry');
        rows.delete(id);
      },
      deleteAllEntries: async () => {
        calls.push('deleteAllEntries');
        rows.clear();
      },
      fetchSettings: async () => (calls.push('fetchSettings'), state.settings),
      upsertSettings: vi.fn(async (row: SettingsRow) => {
        calls.push('upsertSettings');
        state.settings = row;
      }),
      upsertSnapshot: async (row) => {
        calls.push('upsertSnapshot');
        snapshotRows.set(row.snapshot_date, row);
      },
      fetchSnapshots: async () => (calls.push('fetchSnapshots'), [...snapshotRows.values()]),
      deleteAllSnapshots: async () => {
        calls.push('deleteAllSnapshots');
        snapshotRows.clear();
      },
    };
    return { db, rows, snapshotRows, state, calls };
  }

  async function signedInWith(online: () => boolean) {
    const seed = [entry('a', '2025-03-04'), entry('b', '2025-03-05')];
    const settings = settingsToRow({ ...DEFAULT_SETTINGS, colorScheme: 'dark' }, ACC, '2025-03-01T00:00:00.000Z');
    const snapshots = seed.map((e) => snapshotToRow(buildSnapshot([e], 'day', AT, e.usageDate), ACC));
    const account = accountDb(seed, settings, snapshots);
    const remote = createRemoteStore(
      account.db,
      ACC,
      createDataStore(new MemoryBackend()),
      createSyncQueue(ACC, createMemoryKeyValueStorage()),
      { isOnline: online },
    );
    const { service, signOut } = authService(SIGNED_IN);
    const el = await mount(service, remote);
    return { ...account, settingsRow: settings, remote, signOut, el };
  }

  it('confirming deletes the entries, then the snapshots, keeps the settings row and stays signed in', async () => {
    const { el, calls, rows, snapshotRows, state, settingsRow, signOut, db } = await signedInWith(() => true);
    expectNoOldDataControls(el);
    expect(el.textContent).toContain(
      'Remove all usage you have entered from your account. Your account, name and settings stay.',
    );

    await click(buttonNamed(el, 'Remove my usage data'));
    const parts = dialogParts(el)!;
    expect(parts.title).toBe('Remove 2 entries?');
    expect(parts.description).toBe(SIGNED_IN_SENTENCE);
    expectNoOldDataControls(el);

    calls.length = 0;
    await click(buttonNamed(el, 'Remove 2 entries'));

    expect(calls).toEqual(['deleteAllEntries', 'deleteAllSnapshots']);
    expect(rows.size).toBe(0);
    expect(snapshotRows.size).toBe(0);
    expect(state.settings).toEqual(settingsRow);
    expect(db.upsertSettings).not.toHaveBeenCalled();
    expect(signOut).not.toHaveBeenCalled();
    expect(el.querySelector('[role="status"]')?.textContent).toBe('Removed 2 entries.');
  });

  it('offline, the removal waits in the queue and the message says it will sync', async () => {
    let online = true;
    const { el, calls, rows, remote } = await signedInWith(() => online);
    online = false;
    calls.length = 0;

    await click(buttonNamed(el, 'Remove my usage data'));
    await click(buttonNamed(el, 'Remove 2 entries'));

    expect(calls).toEqual([]);
    expect(rows.size).toBe(2);
    expect(el.querySelector('[role="status"]')?.textContent).toBe(
      "Removed 2 entries. The change will sync when you're back online.",
    );

    online = true;
    await act(async () => remote.sync());
    expect(calls).toEqual(['deleteAllEntries', 'deleteAllSnapshots']);
    expect(rows.size).toBe(0);
  });
});
