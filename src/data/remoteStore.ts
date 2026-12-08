import { ActivityEntrySchema, type ActivityEntry } from '../domain/types';
import { EMISSION_FACTOR_TABLE } from '../domain/emissionFactors';
import { usageDateOf } from '../domain/usageLog';
import {
  DEFAULT_SETTINGS,
  UserSettingsSchema,
  type DataStore,
  type LoadEntriesResult,
  type UserSettings,
} from './dataStore';
import { buildSnapshot, rowToSnapshot, snapshotToRow, type FootprintSnapshot, type SnapshotRow } from './footprintSnapshot';
import { remoteWins, type SyncOp, type SyncOpInput, type SyncQueue } from './syncQueue';

export interface EntryRow {
  id: string;
  account_id: string;
  category: string;
  reporting_period: string;
  quantity: number | string;
  unit: string;
  details: unknown;
  factor_table_version: string;
  created_at: string;
  updated_at: string;
  /** Usage date (`YYYY-MM-DD`, migration 0004). Null for rows created before it. */
  usage_date?: string | null;
}

export interface SettingsRow {
  account_id: string;
  reporting_period: string;
  color_scheme: string;
  dismissed_recommendation_ids: string[];
  ai_explanations_enabled: boolean;
  updated_at: string;
}

/** Thin boundary over the Supabase tables. Mocked in tests. Every method throws on failure. */
export interface RemoteDb {
  fetchEntries(): Promise<EntryRow[]>;
  fetchEntry(id: string): Promise<EntryRow | null>;
  upsertEntry(row: EntryRow): Promise<void>;
  deleteEntry(id: string): Promise<void>;
  deleteAllEntries(): Promise<void>;
  fetchSettings(): Promise<SettingsRow | null>;
  upsertSettings(row: SettingsRow): Promise<void>;
  upsertSnapshot(row: SnapshotRow): Promise<void>;
  /** Newest first. */
  fetchSnapshots(limit?: number): Promise<SnapshotRow[]>;
  deleteAllSnapshots(): Promise<void>;
}

interface QueryResult<T> {
  data: T;
  error: { message: string } | null;
}
type Builder = {
  select(cols?: string): Builder & PromiseLike<QueryResult<unknown>>;
  eq(col: string, v: string): Builder & PromiseLike<QueryResult<unknown>>;
  maybeSingle(): PromiseLike<QueryResult<unknown>>;
  upsert(row: unknown): PromiseLike<QueryResult<unknown>>;
  order(col: string, opts?: { ascending?: boolean }): Builder & PromiseLike<QueryResult<unknown>>;
  limit(n: number): Builder & PromiseLike<QueryResult<unknown>>;
  delete(): Builder & PromiseLike<QueryResult<unknown>>;
};

export function createSupabaseRemoteDb(
  client: { from: (table: string) => unknown },
  accountId: string,
): RemoteDb {
  const t = (name: string) => client.from(name) as Builder;
  const check = <T>(r: QueryResult<T>): T => {
    if (r.error) throw new Error(r.error.message);
    return r.data;
  };
  return {
    async fetchEntries() {
      return (check(await t('activity_entries').select('*').eq('account_id', accountId)) as EntryRow[]) ?? [];
    },
    async fetchEntry(id) {
      return check(await t('activity_entries').select('*').eq('id', id).maybeSingle()) as EntryRow | null;
    },
    async upsertEntry(row) {
      check(await t('activity_entries').upsert(row));
    },
    async deleteEntry(id) {
      check(await t('activity_entries').delete().eq('id', id));
    },
    async deleteAllEntries() {
      check(await t('activity_entries').delete().eq('account_id', accountId));
    },
    async fetchSettings() {
      return check(
        await t('user_settings').select('*').eq('account_id', accountId).maybeSingle(),
      ) as SettingsRow | null;
    },
    async upsertSettings(row) {
      check(await t('user_settings').upsert(row));
    },
    // The primary key is (account_id, reporting_period, snapshot_date), so a plain upsert replaces that day's row.
    async upsertSnapshot(row) {
      check(await t('footprint_snapshots').upsert(row));
    },
    async fetchSnapshots(limit = 365) {
      return (
        (check(
          await t('footprint_snapshots').select('*').eq('account_id', accountId).order('snapshot_date', { ascending: false }).limit(limit),
        ) as SnapshotRow[]) ?? []
      );
    },
    async deleteAllSnapshots() {
      check(await t('footprint_snapshots').delete().eq('account_id', accountId));
    },
  };
}

export function entryToRow(entry: ActivityEntry, accountId: string): EntryRow {
  return {
    id: entry.id,
    account_id: accountId,
    category: entry.category,
    reporting_period: entry.reportingPeriod,
    quantity: entry.quantity,
    unit: entry.unit,
    details: entry.details,
    factor_table_version: EMISSION_FACTOR_TABLE.version,
    created_at: entry.createdAt,
    updated_at: entry.updatedAt,
    usage_date: entry.usageDate ?? null,
  };
}

/** Returns null when the row fails validation, so one bad row never breaks the list. */
export function rowToEntry(row: EntryRow): ActivityEntry | null {
  const parsed = ActivityEntrySchema.safeParse({
    id: row.id,
    category: row.category,
    reportingPeriod: row.reporting_period,
    quantity: Number(row.quantity),
    unit: row.unit,
    details: row.details,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    usageDate: row.usage_date ?? undefined,
  });
  return parsed.success ? parsed.data : null;
}

export function settingsToRow(s: UserSettings, accountId: string, updatedAt: string): SettingsRow {
  return {
    account_id: accountId,
    reporting_period: s.reportingPeriod,
    color_scheme: s.colorScheme,
    dismissed_recommendation_ids: s.dismissedRecommendationIds,
    ai_explanations_enabled: s.aiExplanationsEnabled,
    updated_at: updatedAt,
  };
}

export function rowToSettings(row: SettingsRow): UserSettings | null {
  const parsed = UserSettingsSchema.safeParse({
    reportingPeriod: row.reporting_period,
    colorScheme: row.color_scheme,
    dismissedRecommendationIds: row.dismissed_recommendation_ids,
    aiExplanationsEnabled: row.ai_explanations_enabled,
  });
  return parsed.success ? parsed.data : null;
}

export type SyncState = 'synced' | 'syncing' | 'pending' | 'offline';

export interface SyncStatus {
  state: SyncState;
  pending: number;
  /** Writes replaced by a newer remote version since the notice was last dismissed. */
  conflicts: number;
}

export interface RemoteDataStore extends DataStore {
  getStatus(): SyncStatus;
  subscribeStatus(listener: (s: SyncStatus) => void): () => void;
  /** Pushes queued writes. Safe to call at any time. */
  sync(): Promise<void>;
  acknowledgeConflicts(): void;
  /** Footprint history for this account, newest first. Throws when offline or on a server error. */
  getSnapshots(limit?: number): Promise<FootprintSnapshot[]>;
}

export interface RemoteStoreOptions {
  isOnline?: () => boolean;
  now?: () => string;
}

/**
 * DataStore backed by Supabase. `cache` mirrors remote data and must NOT be the guest store.
 * Failed or offline writes go to the cache and the queue; a later sync replays them.
 */
export function createRemoteStore(
  db: RemoteDb,
  accountId: string,
  cache: DataStore,
  queue: SyncQueue,
  opts: RemoteStoreOptions = {},
): RemoteDataStore {
  const isOnline = opts.isOnline ?? (() => (typeof navigator === 'undefined' ? true : navigator.onLine !== false));
  const nowIso = opts.now ?? (() => new Date().toISOString());
  const listeners = new Set<(s: SyncStatus) => void>();
  let status: SyncStatus = { state: queue.list().length ? 'pending' : 'synced', pending: queue.list().length, conflicts: 0 };
  let draining: Promise<void> | null = null;

  const setStatus = (patch: Partial<SyncStatus>) => {
    status = { ...status, ...patch };
    listeners.forEach((l) => l(status));
  };
  const refreshPending = (failed: boolean) => {
    const pending = queue.list().length;
    setStatus({ pending, state: pending === 0 ? 'synced' : isOnline() && !failed ? 'pending' : failed && !isOnline() ? 'offline' : 'pending' });
  };

  async function applyOp(op: SyncOp): Promise<'applied' | 'conflict'> {
    if (op.kind === 'saveEntry') {
      const remote = await db.fetchEntry(op.entry.id);
      if (remote && remoteWins(op.entry.updatedAt, remote.updated_at)) {
        const winner = rowToEntry(remote);
        if (winner) await cache.saveEntry(winner);
        return 'conflict';
      }
      await db.upsertEntry(entryToRow(op.entry, accountId));
      return 'applied';
    }
    if (op.kind === 'deleteEntry') {
      await db.deleteEntry(op.id);
      return 'applied';
    }
    if (op.kind === 'clearEntries') {
      // Snapshots are derived from the entries, so they go too. Settings and the profile stay.
      await db.deleteAllEntries();
      await db.deleteAllSnapshots();
      return 'applied';
    }
    if (op.kind === 'saveSnapshot') {
      try {
        await db.upsertSnapshot(snapshotToRow(op.snapshot, accountId));
      } catch (err) {
        // Offline: keep the op and retry. Online: the failure is permanent (e.g. table missing, RLS), so drop it
        // rather than block the entry and settings writes queued behind it.
        if (!isOnline()) throw err;
      }
      return 'applied';
    }
    const remote = await db.fetchSettings();
    if (remote && remoteWins(op.updatedAt, remote.updated_at)) {
      const winner = rowToSettings(remote);
      if (winner) await cache.saveSettings(winner);
      return 'conflict';
    }
    await db.upsertSettings(settingsToRow(op.settings, accountId, op.updatedAt));
    return 'applied';
  }

  const sync = (): Promise<void> => {
    if (draining) return draining;
    if (queue.list().length === 0) {
      refreshPending(false);
      return Promise.resolve();
    }
    if (!isOnline()) {
      refreshPending(true);
      return Promise.resolve();
    }
    setStatus({ state: 'syncing' });
    draining = queue
      .drain(applyOp)
      .then((r) => {
        if (r.conflicts.length) setStatus({ conflicts: status.conflicts + r.conflicts.length });
        refreshPending(r.failed);
      })
      .finally(() => {
        draining = null;
      });
    return draining;
  };

  /**
   * Queues one 'day' snapshot per distinct usage date, computed from the cached entries of that date
   * (a zero snapshot when none are left). A failure here never blocks the user's own write.
   */
  async function enqueueDaySnapshots(dates: readonly string[]): Promise<void> {
    if (dates.length === 0) return;
    try {
      const at = nowIso();
      const entries = await cache.getEntries();
      for (const date of new Set(dates)) {
        const snapshot = buildSnapshot(entries.filter((e) => usageDateOf(e) === date), 'day', at, date);
        queue.enqueue({ kind: 'saveSnapshot', snapshot, updatedAt: at });
      }
    } catch {
      /* the next change writes a fresh snapshot */
    }
  }

  const cachedEntry = async (id: string): Promise<ActivityEntry | undefined> =>
    (await cache.getEntries().catch(() => [] as ActivityEntry[])).find((e) => e.id === id);

  /** Runs a remote write; on failure queues it and keeps the local result. Never throws for network errors. */
  async function write(op: SyncOpInput, snapshotDates: readonly string[] = []): Promise<void> {
    queue.enqueue(op);
    await enqueueDaySnapshots(snapshotDates);
    refreshPending(false);
    await sync();
  }

  async function loadEntries(): Promise<LoadEntriesResult> {
    await sync();
    let skipped = 0;
    try {
      if (!isOnline()) throw new Error('offline');
      const rows = await db.fetchEntries();
      const remoteEntries: ActivityEntry[] = [];
      for (const row of rows) {
        const e = rowToEntry(row);
        if (e) remoteEntries.push(e);
        else skipped += 1;
      }
      // Remote is the source of truth for the first load: replace the cached entries wholesale.
      await cache.clearEntries();
      for (const e of remoteEntries) await cache.saveEntry(e);
      // Re-apply writes that could not be sent yet, in queue order.
      for (const op of queue.list()) {
        if (op.kind === 'saveEntry') await cache.saveEntry(op.entry);
        else if (op.kind === 'deleteEntry') await cache.deleteEntry(op.id);
        else if (op.kind === 'clearEntries') await cache.clearEntries();
      }
      refreshPending(false);
    } catch {
      refreshPending(true);
      if (isOnline()) setStatus({ state: 'pending' });
      else setStatus({ state: 'offline' });
    }
    const cached = await cache.loadEntries();
    return { entries: cached.entries, skipped: skipped + cached.skipped };
  }

  return {
    loadEntries,
    async getEntries() {
      return (await loadEntries()).entries;
    },
    async saveEntry(entry) {
      const previous = await cachedEntry(entry.id);
      await cache.saveEntry(entry); // validates before anything is queued
      // An edit that moves the entry to another day changes both days' snapshots.
      const dates = previous ? [usageDateOf(entry), usageDateOf(previous)] : [usageDateOf(entry)];
      await write({ kind: 'saveEntry', entry, updatedAt: entry.updatedAt }, dates);
    },
    async deleteEntry(id) {
      const previous = await cachedEntry(id);
      await cache.deleteEntry(id);
      await write({ kind: 'deleteEntry', id, updatedAt: nowIso() }, previous ? [usageDateOf(previous)] : []);
    },
    async getSettings() {
      try {
        if (!isOnline()) throw new Error('offline');
        const row = await db.fetchSettings();
        const s = row ? rowToSettings(row) : null;
        if (s && !queue.list().some((o) => o.kind === 'saveSettings')) {
          await cache.saveSettings(s);
          return s;
        }
      } catch {
        /* fall back to the cache */
      }
      return cache.getSettings().catch(() => ({ ...DEFAULT_SETTINGS }));
    },
    async saveSettings(settings) {
      await cache.saveSettings(settings);
      // Snapshots describe usage dates, so a settings change writes none.
      await write({ kind: 'saveSettings', settings, updatedAt: nowIso() });
    },
    async clearEntries() {
      await cache.clearEntries();
      // Offline, the op waits in the queue in order; it deletes every entry, then every snapshot.
      await write({ kind: 'clearEntries', updatedAt: nowIso() });
    },
    async getSnapshots(limit) {
      const out: FootprintSnapshot[] = [];
      for (const row of await db.fetchSnapshots(limit)) {
        const s = rowToSnapshot(row);
        if (s) out.push(s);
      }
      return out;
    },
    getStatus: () => status,
    subscribeStatus(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    sync,
    acknowledgeConflicts: () => setStatus({ conflicts: 0 }),
  };
}
