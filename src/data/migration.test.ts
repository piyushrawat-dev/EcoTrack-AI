import { describe, expect, it } from 'vitest';
import { MemoryBackend } from './backends';
import { createDataStore, type DataStore } from './dataStore';
import { createRemoteStore, type EntryRow, type RemoteDb } from './remoteStore';
import { createMemoryKeyValueStorage, createSyncQueue } from './syncQueue';
import { declineMigration, isMigrationDeclined, planMigration, runLocalDataMigration, uuidV5 } from './migration';
import type { ActivityEntry } from '../domain/types';

const entry = (id: string): ActivityEntry => ({
  id,
  category: 'electricity',
  reportingPeriod: 'month',
  quantity: 10,
  unit: 'kWh',
  details: { sourceType: 'grid' },
  createdAt: '2025-01-01T00:00:00.000Z',
  updatedAt: '2025-01-01T00:00:00.000Z',
});

async function seeded(ids: string[]): Promise<DataStore> {
  const s = createDataStore(new MemoryBackend());
  for (const id of ids) await s.saveEntry(entry(id));
  return s;
}

describe('local data migration', () => {
  it('returns no plan for an empty guest store', async () => {
    expect(await planMigration(createDataStore(new MemoryBackend()))).toBeNull();
  });

  it('writes every entry, counts them and clears the guest store on full success', async () => {
    const local = await seeded(['a', 'b']);
    const remote = createDataStore(new MemoryBackend());
    const plan = (await planMigration(local))!;
    const result = await runLocalDataMigration(plan, 'acc-1', remote, local);
    expect(result).toEqual({ migratedCount: 2, errors: [] });
    expect(await remote.getEntries()).toHaveLength(2);
    expect(await local.getEntries()).toHaveLength(0);
  });

  it('keeps guest data on partial failure and creates no duplicates on retry', async () => {
    const local = await seeded(['a', 'b']);
    const backing = createDataStore(new MemoryBackend());
    let failNext = true;
    const flaky: DataStore = {
      ...backing,
      async saveEntry(e) {
        if (e.createdAt && failNext && (await backing.getEntries()).length === 1) {
          failNext = false;
          throw new Error('network');
        }
        return backing.saveEntry(e);
      },
    };
    const plan = (await planMigration(local))!;
    const first = await runLocalDataMigration(plan, 'acc-1', flaky, local);
    expect(first.errors).toHaveLength(1);
    expect(first.migratedCount).toBe(1);
    expect(await local.getEntries()).toHaveLength(2);
    const second = await runLocalDataMigration(plan, 'acc-1', flaky, local);
    expect(second.errors).toEqual([]);
    expect(await backing.getEntries()).toHaveLength(2);
    expect(await local.getEntries()).toHaveLength(0);
  });

  it('is idempotent: the same input maps to the same remote ids', async () => {
    const local = await seeded(['a']);
    const remote = createDataStore(new MemoryBackend());
    const plan = (await planMigration(local))!;
    await runLocalDataMigration(plan, 'acc-1', remote);
    await runLocalDataMigration(plan, 'acc-1', remote);
    expect(await remote.getEntries()).toHaveLength(1);
    expect(await uuidV5('acc-1:a')).toBe(await uuidV5('acc-1:a'));
    expect(await uuidV5('acc-1:a')).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  it('dates each entry by its local creation day and keeps the guest settings on the device', async () => {
    const local = createDataStore(new MemoryBackend());
    const lateEvening = new Date(2025, 0, 31, 23, 30).toISOString(); // local time, whatever the zone
    await local.saveEntry({ ...entry('a'), createdAt: lateEvening, updatedAt: lateEvening });
    await local.saveEntry({ ...entry('b'), usageDate: '2025-01-15' });
    const settings = { ...(await local.getSettings()), colorScheme: 'dark' as const, reportingPeriod: 'year' as const };
    await local.saveSettings(settings);

    const rows = new Map<string, EntryRow>();
    const db: RemoteDb = {
      fetchEntries: async () => [...rows.values()],
      fetchEntry: async (id) => rows.get(id) ?? null,
      upsertEntry: async (r) => void rows.set(r.id, r),
      deleteEntry: async (id) => void rows.delete(id),
      deleteAllEntries: async () => rows.clear(),
      fetchSettings: async () => null,
      upsertSettings: async () => undefined,
      upsertSnapshot: async () => undefined,
      fetchSnapshots: async () => [],
      deleteAllSnapshots: async () => undefined,
    };
    const remote = createRemoteStore(db, 'acc-1', createDataStore(new MemoryBackend()), createSyncQueue('acc-1', createMemoryKeyValueStorage()), { isOnline: () => true });
    const result = await runLocalDataMigration((await planMigration(local))!, 'acc-1', remote, local);

    expect(result).toEqual({ migratedCount: 2, errors: [] });
    expect(rows.get(await uuidV5('acc-1:a'))?.usage_date).toBe('2025-01-31');
    expect(rows.get(await uuidV5('acc-1:b'))?.usage_date).toBe('2025-01-15');
    expect(await local.getEntries()).toEqual([]);
    expect(await local.getSettings()).toEqual(settings);
  });

  it('declining changes nothing and is remembered', async () => {
    const local = await seeded(['a']);
    const mem = new Map<string, string>();
    const storage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
    expect(isMigrationDeclined(storage)).toBe(false);
    declineMigration(storage);
    expect(isMigrationDeclined(storage)).toBe(true);
    expect(await local.getEntries()).toHaveLength(1);
  });
  it('keeps guest data when the remote rejects writes (queued only), then migrates settings on success', async () => {
    const local = await seeded(['a']);
    await local.saveSettings({ ...(await local.getSettings()), colorScheme: 'dark' });
    let reject = true;
    const rows = new Map<string, unknown>();
    let savedSettings: { color_scheme: string } | null = null;
    const db: RemoteDb = {
      fetchEntries: async () => [],
      fetchEntry: async () => null,
      upsertEntry: async (r) => {
        if (reject) throw new Error('rls');
        rows.set(r.id, r);
      },
      deleteEntry: async () => undefined,
      deleteAllEntries: async () => undefined,
      fetchSettings: async () => null,
      upsertSettings: async (r) => {
        if (reject) throw new Error('rls');
        savedSettings = r;
      },
      upsertSnapshot: async () => {
        if (reject) throw new Error('rls');
      },
      fetchSnapshots: async () => [],
      deleteAllSnapshots: async () => undefined,
    };
    const remote = createRemoteStore(db, 'acc-1', createDataStore(new MemoryBackend()), createSyncQueue('acc-1', createMemoryKeyValueStorage()), { isOnline: () => true });
    const plan = (await planMigration(local))!;
    const first = await runLocalDataMigration(plan, 'acc-1', remote, local);
    expect(first.errors.length).toBeGreaterThan(0);
    expect(await local.getEntries()).toHaveLength(1);
    reject = false;
    const second = await runLocalDataMigration(plan, 'acc-1', remote, local);
    expect(second.errors).toEqual([]);
    expect(rows.size).toBe(1);
    expect(savedSettings).toMatchObject({ color_scheme: 'dark' });
    expect(await local.getEntries()).toHaveLength(0);
  });});
