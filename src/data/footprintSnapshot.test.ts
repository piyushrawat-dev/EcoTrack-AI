import { describe, expect, it } from 'vitest';
import { MemoryBackend } from './backends';
import { createDataStore } from './dataStore';
import { buildSnapshot, rowToSnapshot, snapshotToRow, type SnapshotRow } from './footprintSnapshot';
import { createRemoteStore, type EntryRow, type RemoteDb, type SettingsRow } from './remoteStore';
import { createMemoryKeyValueStorage, createSyncQueue } from './syncQueue';
import { EMISSION_FACTOR_TABLE } from '../domain/emissionFactors';
import type { ActivityEntry } from '../domain/types';

const ACC = '11111111-1111-4111-8111-111111111111';
const AT = '2025-03-05T10:00:00.000Z';
const DAY = '2025-03-04';

const entry = (id: string, over: Partial<ActivityEntry> = {}): ActivityEntry =>
  ({
    id,
    category: 'electricity',
    reportingPeriod: 'month',
    quantity: 100,
    unit: 'kWh',
    details: { sourceType: 'grid' },
    createdAt: AT,
    updatedAt: AT,
    usageDate: DAY,
    ...over,
  }) as ActivityEntry;

function mockDb(opts: { failSnapshots?: () => boolean } = {}) {
  const snapshots = new Map<string, SnapshotRow>();
  const entries = new Map<string, EntryRow>();
  const calls = { upsertSnapshot: 0 };
  const db: RemoteDb = {
    fetchEntries: async () => [...entries.values()],
    fetchEntry: async (id) => entries.get(id) ?? null,
    upsertEntry: async (r) => void entries.set(r.id, r),
    deleteEntry: async (id) => void entries.delete(id),
    deleteAllEntries: async () => entries.clear(),
    fetchSettings: async (): Promise<SettingsRow | null> => null,
    upsertSettings: async () => undefined,
    upsertSnapshot: async (r) => {
      calls.upsertSnapshot += 1;
      if (opts.failSnapshots?.()) throw new Error('offline');
      // Same primary key as the table: (account_id, reporting_period, snapshot_date).
      snapshots.set(`${r.account_id}|${r.reporting_period}|${r.snapshot_date}`, r);
    },
    fetchSnapshots: async () => [...snapshots.values()],
    deleteAllSnapshots: async () => snapshots.clear(),
  };
  return { db, snapshots, calls };
}

function store(db: RemoteDb, online = () => true) {
  const queue = createSyncQueue(ACC, createMemoryKeyValueStorage());
  const remote = createRemoteStore(db, ACC, createDataStore(new MemoryBackend()), queue, {
    isOnline: online,
    now: () => AT,
  });
  return { remote, queue };
}

describe('footprint snapshot mapping', () => {
  it('computes total, category subtotals, top contributors and the factor table version', () => {
    const s = buildSnapshot([entry('a'), entry('b', { category: 'waste', details: { wasteType: 'landfill' }, unit: 'kg' } as Partial<ActivityEntry>)], 'month', AT);
    expect(s.reportingPeriod).toBe('month');
    expect(s.snapshotDate).toBe('2025-03-05');
    expect(s.factorTableVersion).toBe(EMISSION_FACTOR_TABLE.version);
    expect(s.entryCount).toBe(2);
    const sum = Object.values(s.categorySubtotals).reduce((a, b) => a + b, 0);
    expect(s.totalKgCo2e).toBeCloseTo(sum, 0);
    expect(s.topContributors.categories[0]?.id).toBeDefined();
    expect(s.topContributors.entries.length).toBeLessThanOrEqual(5);
  });

  it('takes the snapshot date from its argument, else the UTC day of capturedAt', () => {
    const daily = buildSnapshot([entry('a', { reportingPeriod: 'day' })], 'day', AT, DAY);
    expect(daily).toMatchObject({ reportingPeriod: 'day', snapshotDate: DAY, capturedAt: AT, entryCount: 1 });
    expect(daily.totalKgCo2e).toBe(45);
    expect(buildSnapshot([], 'day', AT).snapshotDate).toBe('2025-03-05');
  });

  it('caps top entries at five and handles an empty list', () => {
    const many = Array.from({ length: 8 }, (_, i) => entry(`e${i}`, { quantity: 10 + i }));
    expect(buildSnapshot(many, 'month', AT).topContributors.entries).toHaveLength(5);
    const empty = buildSnapshot([], 'week', AT);
    expect(empty.totalKgCo2e).toBe(0);
    expect(empty.topContributors).toEqual({ categories: [], entries: [] });
  });

  it('maps to an RLS-shaped row owned by the account and back', () => {
    const s = buildSnapshot([entry('a')], 'month', AT);
    const row = snapshotToRow(s, ACC);
    // RLS: policies compare account_id to auth.uid(); the key is (account_id, period, date).
    expect(row.account_id).toBe(ACC);
    expect(row).toMatchObject({
      reporting_period: 'month',
      snapshot_date: '2025-03-05',
      total_kg_co2e: s.totalKgCo2e,
      factor_table_version: EMISSION_FACTOR_TABLE.version,
      updated_at: AT,
    });
    expect(rowToSnapshot(row)).toEqual(s);
    // numeric columns can arrive as strings
    expect(rowToSnapshot({ ...row, total_kg_co2e: String(s.totalKgCo2e) })?.totalKgCo2e).toBe(s.totalKgCo2e);
  });

  it('returns null for malformed rows', () => {
    const row = snapshotToRow(buildSnapshot([], 'month', AT), ACC);
    expect(rowToSnapshot({ ...row, reporting_period: 'decade' })).toBeNull();
    expect(rowToSnapshot({ ...row, category_subtotals: null })).toBeNull();
    expect(rowToSnapshot({ ...row, total_kg_co2e: 'abc' })).toBeNull();
  });
});

describe('footprint snapshots in the remote store', () => {
  // The daily rules (one 'day' snapshot per usage date, zero after the last delete, none on a settings
  // change) are tested in remoteStore.test.ts.
  it('queues one snapshot while offline and writes it when sync runs', async () => {
    const { db, snapshots, calls } = mockDb();
    let online = false;
    const { remote, queue } = store(db, () => online);
    await remote.saveEntry(entry('a'));
    await remote.saveEntry(entry('b'));
    expect(snapshots.size).toBe(0);
    expect(queue.list().filter((o) => o.kind === 'saveSnapshot')).toHaveLength(1);
    online = true;
    await remote.sync();
    expect(calls.upsertSnapshot).toBe(1);
    expect([...snapshots.values()][0]!.entry_count).toBe(2);
    expect(queue.list()).toHaveLength(0);
  });

  it('keeps the snapshot queued while offline and writes it once back online', async () => {
    let fail = true;
    const { db, snapshots } = mockDb({ failSnapshots: () => fail });
    const { remote, queue } = store(db, () => !fail);
    await remote.saveEntry(entry('a'));
    expect(queue.list().map((o) => o.kind)).toContain('saveSnapshot');
    fail = false;
    await remote.sync();
    expect(snapshots.size).toBe(1);
  });

  it('exposes history as mapped snapshots and deletes it when the usage data is removed', async () => {
    const { db, snapshots } = mockDb();
    const { remote } = store(db);
    await remote.saveEntry(entry('a'));
    const history = await remote.getSnapshots();
    expect(history).toHaveLength(1);
    expect(history[0]!.totalKgCo2e).toBeGreaterThan(0);
    expect(history[0]!.snapshotDate).toBe(DAY);
    await remote.clearEntries();
    expect(snapshots.size).toBe(0);
  });

  it('drops a permanently rejected snapshot so later entry writes still sync', async () => {
    const { db, calls } = mockDb({ failSnapshots: () => true });
    const { remote, queue } = store(db);
    await remote.saveEntry(entry('a'));
    await remote.saveEntry(entry('b'));
    await remote.sync();
    expect(calls.upsertSnapshot).toBeGreaterThan(0);
    expect((await db.fetchEntries()).map((e) => e.id).sort()).toEqual(['a', 'b']);
    expect(queue.list()).toHaveLength(0);
  });
});
