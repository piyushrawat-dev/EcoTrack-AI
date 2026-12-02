import {
  ActivityEntrySchema,
  type ActivityEntry,
  type BackupFile,
} from '../domain/types';
import { EMISSION_FACTOR_TABLE } from '../domain/emissionFactors';
import {
  DEFAULT_SETTINGS,
  UserSettingsSchema,
  type DataStore,
  type ImportBackupResult,
  type LoadEntriesResult,
  type UserSettings,
} from './dataStore';
import { remoteWins, type SyncOp, type SyncQueue } from './syncQueue';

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

  /** Runs a remote write; on failure queues it and keeps the local result. Never throws for network errors. */
  async function write(op: Parameters<SyncQueue['enqueue']>[0]): Promise<void> {
    queue.enqueue(op);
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
      // Remote is the source of truth for the first load: replace the cache wholesale.
      await cache.deleteAllData();
      for (const e of remoteEntries) await cache.saveEntry(e);
      // Re-apply writes that could not be sent yet.
      for (const op of queue.list()) {
        if (op.kind === 'saveEntry') await cache.saveEntry(op.entry);
        else if (op.kind === 'deleteEntry') await cache.deleteEntry(op.id);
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
      await cache.saveEntry(entry); // validates before anything is queued
      await write({ kind: 'saveEntry', entry, updatedAt: entry.updatedAt });
    },
    async deleteEntry(id) {
      await cache.deleteEntry(id);
      await write({ kind: 'deleteEntry', id, updatedAt: nowIso() });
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
      await write({ kind: 'saveSettings', settings, updatedAt: nowIso() });
    },
    async deleteAllData() {
      await cache.deleteAllData();
      await db.deleteAllEntries();
    },
    exportBackup: () => cache.exportBackup() as Promise<BackupFile>,
    async importBackup(input): Promise<ImportBackupResult> {
      const result = await cache.importBackup(input);
      if (result.errors.length === 0) {
        for (const entry of (await cache.getEntries())) {
          queue.enqueue({ kind: 'saveEntry', entry, updatedAt: entry.updatedAt });
        }
        await sync();
      }
      return result;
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
