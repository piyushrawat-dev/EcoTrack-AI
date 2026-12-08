import { describe, expect, it } from 'vitest';
import { MemoryBackend } from './backends';
import { DEFAULT_SETTINGS, createDataStore } from './dataStore';
import { snapshotToRow, buildSnapshot, type SnapshotRow } from './footprintSnapshot';
import {
  createRemoteStore,
  entryToRow,
  rowToEntry,
  settingsToRow,
  type EntryRow,
  type RemoteDb,
  type SettingsRow,
} from './remoteStore';
import { createMemoryKeyValueStorage, createSyncQueue, type KeyValueStorage } from './syncQueue';
import type { ActivityEntry } from '../domain/types';

const ACC = '22222222-2222-4222-8222-222222222222';
const AT = '2025-03-05T10:00:00.000Z';
const LATER = '2025-03-05T11:00:00.000Z';
const D1 = '2025-03-04';
const D2 = '2025-03-05';

/** 10 kWh of grid electricity a day: 4.5 kg CO2e. */
const entry = (id: string, over: Partial<ActivityEntry> = {}): ActivityEntry =>
  ({
    id,
    category: 'electricity',
    reportingPeriod: 'day',
    quantity: 10,
    unit: 'kWh',
    details: { sourceType: 'grid' },
    createdAt: AT,
    updatedAt: AT,
    usageDate: D1,
    ...over,
  }) as ActivityEntry;

const SETTINGS_ROW: SettingsRow = settingsToRow(
  { ...DEFAULT_SETTINGS, colorScheme: 'dark', dismissedRecommendationIds: ['rec.waste.cut-10'] },
  ACC,
  '2025-03-01T00:00:00.000Z',
);

/** In-memory RemoteDb that records every call in order. `failDeletes` makes the delete-all calls throw. */
function mockDb(seed: { entries?: ActivityEntry[]; settings?: SettingsRow; snapshots?: SnapshotRow[] } = {}) {
  const entries = new Map<string, EntryRow>((seed.entries ?? []).map((e) => [e.id, entryToRow(e, ACC)]));
  const snapshots = new Map<string, SnapshotRow>((seed.snapshots ?? []).map((s) => [`${s.reporting_period}|${s.snapshot_date}`, s]));
  const state = { settings: seed.settings ?? null, failDeletes: false };
  const calls: string[] = [];
  const logged =
    <A extends unknown[], R>(name: string, fn: (...args: A) => R) =>
    async (...args: A): Promise<Awaited<R>> => {
      calls.push(name);
      return await fn(...args);
    };
  const failIfAsked = () => {
    if (state.failDeletes) throw new Error('server error');
  };
  const db: RemoteDb = {
    fetchEntries: logged('fetchEntries', () => [...entries.values()]),
    fetchEntry: logged('fetchEntry', (id: string) => entries.get(id) ?? null),
    upsertEntry: logged('upsertEntry', (row: EntryRow) => void entries.set(row.id, row)),
    deleteEntry: logged('deleteEntry', (id: string) => void entries.delete(id)),
    deleteAllEntries: logged('deleteAllEntries', () => {
      failIfAsked();
      entries.clear();
    }),
    fetchSettings: logged('fetchSettings', () => state.settings),
    upsertSettings: logged('upsertSettings', (row: SettingsRow) => {
      state.settings = row;
    }),
    // Same primary key as the table: (account_id, reporting_period, snapshot_date).
    upsertSnapshot: logged('upsertSnapshot', (row: SnapshotRow) => {
      snapshots.set(`${row.reporting_period}|${row.snapshot_date}`, row);
    }),
    fetchSnapshots: logged('fetchSnapshots', () => [...snapshots.values()]),
    deleteAllSnapshots: logged('deleteAllSnapshots', () => {
      failIfAsked();
      snapshots.clear();
    }),
  };
  return { db, entries, snapshots, calls, state };
}

function store(db: RemoteDb, opts: { online?: () => boolean; storage?: KeyValueStorage } = {}) {
  const queue = createSyncQueue(ACC, opts.storage ?? createMemoryKeyValueStorage());
  const remote = createRemoteStore(db, ACC, createDataStore(new MemoryBackend()), queue, {
    isOnline: opts.online ?? (() => true),
    now: () => AT,
  });
  return { remote, queue };
}

describe('entry rows: usage_date', () => {
  it('writes usage_date from the usage date, and null without one', () => {
    expect(entryToRow(entry('a'), ACC).usage_date).toBe(D1);
    const undated = entry('b');
    delete undated.usageDate;
    expect(entryToRow(undated, ACC).usage_date).toBeNull();
  });

  it('reads usage_date back, and treats null or a missing column as no usage date', () => {
    const dated = entry('a');
    expect(rowToEntry(entryToRow(dated, ACC))).toEqual(dated);
    const row = entryToRow(dated, ACC);
    expect(rowToEntry({ ...row, usage_date: null })?.usageDate).toBeUndefined();
    const beforeMigration: EntryRow = { ...row };
    delete beforeMigration.usage_date;
    expect(rowToEntry(beforeMigration)?.usageDate).toBeUndefined();
    expect(rowToEntry({ ...row, usage_date: '2025-02-30' })).toBeNull();
  });
});

describe('removing usage data (clearEntries)', () => {
  it('online: deletes every entry, then every snapshot, and leaves the settings row alone', async () => {
    const seededSnapshot = snapshotToRow(buildSnapshot([entry('a')], 'day', AT, D1), ACC);
    const { db, entries, snapshots, calls, state } = mockDb({
      entries: [entry('a'), entry('b', { usageDate: D2 })],
      settings: SETTINGS_ROW,
      snapshots: [seededSnapshot],
    });
    const { remote, queue } = store(db);
    expect((await remote.loadEntries()).entries).toHaveLength(2);
    calls.length = 0;

    await remote.clearEntries();

    expect(calls).toEqual(['deleteAllEntries', 'deleteAllSnapshots']);
    expect(entries.size).toBe(0);
    expect(snapshots.size).toBe(0);
    expect(state.settings).toEqual(SETTINGS_ROW);
    expect(queue.list()).toHaveLength(0);
    expect(remote.getStatus()).toMatchObject({ state: 'synced', pending: 0 });
    expect((await remote.loadEntries()).entries).toEqual([]);
  });

  it('offline: queues one op that reaches the server only when sync runs', async () => {
    const { db, entries, calls } = mockDb({ entries: [entry('a'), entry('b')], settings: SETTINGS_ROW });
    let online = true;
    const { remote, queue } = store(db, { online: () => online });
    await remote.loadEntries();
    online = false;
    calls.length = 0;

    await remote.clearEntries();

    expect(queue.list().map((op) => op.kind)).toEqual(['clearEntries']);
    expect(calls).toEqual([]);
    expect(entries.size).toBe(2);
    expect((await remote.loadEntries()).entries).toEqual([]);
    expect(remote.getStatus()).toMatchObject({ state: 'offline', pending: 1 });

    online = true;
    await remote.sync();
    expect(calls).toEqual(['deleteAllEntries', 'deleteAllSnapshots']);
    expect(entries.size).toBe(0);
    expect(queue.list()).toHaveLength(0);
    expect(remote.getStatus()).toMatchObject({ state: 'synced', pending: 0 });
  });

  it('offline: runs in queue order with the saves around it', async () => {
    const { db, entries, snapshots, calls } = mockDb({ entries: [entry('a')] });
    let online = true;
    const { remote } = store(db, { online: () => online });
    await remote.loadEntries();
    online = false;
    await remote.saveEntry(entry('x', { usageDate: D2 }));
    await remote.clearEntries();
    await remote.saveEntry(entry('y', { usageDate: D2 }));
    calls.length = 0;

    online = true;
    await remote.sync();

    // The later snapshot of the same day replaces the earlier queued one, so it runs after the clear.
    expect(calls.filter((c) => c !== 'fetchEntry')).toEqual([
      'upsertEntry',
      'deleteAllEntries',
      'deleteAllSnapshots',
      'upsertEntry',
      'upsertSnapshot',
    ]);
    expect([...entries.keys()]).toEqual(['y']);
    expect([...snapshots.values()].map((s) => [s.snapshot_date, s.entry_count])).toEqual([[D2, 1]]);
  });

  it('loadEntries re-applies a queued clear, and the writes after it, over the fetched rows', async () => {
    const storage = createMemoryKeyValueStorage();
    const { db, state } = mockDb({ entries: [entry('a'), entry('b')] });
    // First session: removed while offline, then one new entry.
    const first = store(db, { online: () => false, storage });
    await first.remote.clearEntries();
    await first.remote.saveEntry(entry('c', { usageDate: D2 }));

    // Next session: online, but the server keeps failing the delete, so the clear stays queued.
    state.failDeletes = true;
    const next = store(db, { storage });
    const loaded = await next.remote.loadEntries();
    expect(loaded.entries.map((e) => e.id)).toEqual(['c']);
    expect(next.queue.list()[0]?.kind).toBe('clearEntries');

    state.failDeletes = false;
    await next.remote.sync();
    expect((await db.fetchEntries()).map((r) => r.id)).toEqual(['c']);
    expect(next.queue.list()).toHaveLength(0);
  });
});

describe('daily footprint snapshots', () => {
  const snapshotOn = (snapshots: Map<string, SnapshotRow>, date: string) => snapshots.get(`day|${date}`);

  it('a save writes a day snapshot keyed by the usage date; a second save that day replaces it', async () => {
    const { db, snapshots } = mockDb();
    const { remote } = store(db);
    await remote.saveEntry(entry('a'));
    expect(snapshots.size).toBe(1);
    expect(snapshotOn(snapshots, D1)).toMatchObject({
      account_id: ACC,
      reporting_period: 'day',
      snapshot_date: D1,
      total_kg_co2e: 4.5,
      entry_count: 1,
    });
    await remote.saveEntry(entry('b', { quantity: 20 }));
    expect(snapshots.size).toBe(1);
    expect(snapshotOn(snapshots, D1)).toMatchObject({ total_kg_co2e: 13.5, entry_count: 2 });
  });

  it('an entry on another date gets its own snapshot', async () => {
    const { db, snapshots } = mockDb();
    const { remote } = store(db);
    await remote.saveEntry(entry('a'));
    await remote.saveEntry(entry('b'));
    await remote.saveEntry(entry('c', { usageDate: D2, quantity: 30 }));
    expect([...snapshots.keys()].sort()).toEqual([`day|${D1}`, `day|${D2}`]);
    expect(snapshotOn(snapshots, D1)).toMatchObject({ entry_count: 2, total_kg_co2e: 9 });
    expect(snapshotOn(snapshots, D2)).toMatchObject({ entry_count: 1, total_kg_co2e: 13.5 });
  });

  it('deleting the last entry of a date writes a zero snapshot', async () => {
    const { db, snapshots } = mockDb();
    const { remote } = store(db);
    await remote.saveEntry(entry('a'));
    await remote.saveEntry(entry('b'));
    await remote.deleteEntry('a');
    expect(snapshotOn(snapshots, D1)).toMatchObject({ entry_count: 1, total_kg_co2e: 4.5 });
    await remote.deleteEntry('b');
    expect(snapshotOn(snapshots, D1)).toMatchObject({
      entry_count: 0,
      total_kg_co2e: 0,
      category_subtotals: { electricity: 0, transportation: 0, products: 0, waste: 0 },
    });
  });

  it('an edit that moves an entry to another date refreshes both dates', async () => {
    const { db, snapshots } = mockDb();
    const { remote } = store(db);
    await remote.saveEntry(entry('a'));
    await remote.saveEntry(entry('a', { usageDate: D2, updatedAt: LATER }));
    expect(snapshotOn(snapshots, D1)).toMatchObject({ entry_count: 0, total_kg_co2e: 0 });
    expect(snapshotOn(snapshots, D2)).toMatchObject({ entry_count: 1, total_kg_co2e: 4.5 });
  });

  it('a settings change writes no snapshot', async () => {
    const { db, snapshots, calls } = mockDb();
    const { remote } = store(db);
    await remote.saveEntry(entry('a'));
    const before = calls.filter((c) => c === 'upsertSnapshot').length;
    await remote.saveSettings({ ...DEFAULT_SETTINGS, reportingPeriod: 'year' });
    expect(calls.filter((c) => c === 'upsertSnapshot')).toHaveLength(before);
    expect(calls).toContain('upsertSettings');
    expect([...snapshots.keys()]).toEqual([`day|${D1}`]);
  });

  it('dates an entry without a usage date by the local day it was created', async () => {
    const { db, snapshots } = mockDb();
    const { remote } = store(db);
    const lateEvening = new Date(2025, 0, 31, 23, 30).toISOString();
    const legacy = entry('old', { createdAt: lateEvening, updatedAt: lateEvening });
    delete legacy.usageDate;
    await remote.saveEntry(legacy);
    expect([...snapshots.keys()]).toEqual(['day|2025-01-31']);
  });
});
