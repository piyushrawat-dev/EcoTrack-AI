import type { ActivityEntry } from '../domain/types';
import type { UserSettings } from './dataStore';
import type { FootprintSnapshot } from './footprintSnapshot';

export type SyncOp =
  | { opId: string; kind: 'saveEntry'; entry: ActivityEntry; updatedAt: string; createdAt: number }
  | { opId: string; kind: 'deleteEntry'; id: string; updatedAt: string; createdAt: number }
  | { opId: string; kind: 'saveSettings'; settings: UserSettings; updatedAt: string; createdAt: number }
  | { opId: string; kind: 'saveSnapshot'; snapshot: FootprintSnapshot; updatedAt: string; createdAt: number }
  /** "Remove my usage data": every entry and every footprint snapshot of the account. */
  | { opId: string; kind: 'clearEntries'; updatedAt: string; createdAt: number };

export type SyncOpInput =
  | { kind: 'saveEntry'; entry: ActivityEntry; updatedAt: string }
  | { kind: 'deleteEntry'; id: string; updatedAt: string }
  | { kind: 'saveSettings'; settings: UserSettings; updatedAt: string }
  | { kind: 'saveSnapshot'; snapshot: FootprintSnapshot; updatedAt: string }
  | { kind: 'clearEntries'; updatedAt: string };

export type ApplyResult = 'applied' | 'conflict';

export interface DrainResult {
  applied: number;
  /** Ops where the remote version was newer and kept. */
  conflicts: SyncOp[];
  /** Ops still queued (a failure stops the drain and keeps order). */
  remaining: number;
  failed: boolean;
}

export interface SyncQueue {
  enqueue(op: SyncOpInput): SyncOp;
  list(): SyncOp[];
  drain(apply: (op: SyncOp) => Promise<ApplyResult>): Promise<DrainResult>;
}

export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function createMemoryKeyValueStorage(): KeyValueStorage {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) };
}

/** Later timestamp wins; a tie keeps the local (queued) write. Compares as instants, not strings. */
export function remoteWins(localUpdatedAt: string, remoteUpdatedAt: string): boolean {
  return Date.parse(remoteUpdatedAt) > Date.parse(localUpdatedAt);
}

export const syncQueueKey = (accountId: string) => `ecotrack-ai:sync-queue:${accountId}`;

/** Offline write queue, persisted per account and ordered by creation time. */
export function createSyncQueue(
  accountId: string,
  storage: KeyValueStorage = globalThis.localStorage,
): SyncQueue {
  const key = syncQueueKey(accountId);
  let counter = 0;
  const read = (): SyncOp[] => {
    try {
      const raw = storage.getItem(key);
      const parsed: unknown = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? (parsed as SyncOp[]) : [];
    } catch {
      return [];
    }
  };
  const write = (ops: SyncOp[]) => storage.setItem(key, JSON.stringify(ops));
  const sorted = (ops: SyncOp[]) => [...ops].sort((a, b) => a.createdAt - b.createdAt);

  return {
    enqueue(input) {
      counter += 1;
      const op = { ...input, opId: `${Date.now()}-${counter}-${Math.random().toString(36).slice(2, 8)}`, createdAt: Date.now() * 1000 + counter } as SyncOp;
      // A snapshot supersedes any queued snapshot for the same period and day, so offline edits queue one write, not many.
      const kept = read().filter(
        (o) =>
          !(op.kind === 'saveSnapshot' && o.kind === 'saveSnapshot' && o.snapshot.reportingPeriod === op.snapshot.reportingPeriod && o.snapshot.snapshotDate === op.snapshot.snapshotDate),
      );
      write(sorted([...kept, op]));
      return op;
    },
    list: () => sorted(read()),
    async drain(apply) {
      const conflicts: SyncOp[] = [];
      let applied = 0;
      let failed = false;
      for (const op of sorted(read())) {
        try {
          const result = await apply(op);
          if (result === 'conflict') conflicts.push(op);
          else applied += 1;
          write(read().filter((o) => o.opId !== op.opId));
        } catch {
          failed = true;
          break;
        }
      }
      return { applied, conflicts, remaining: read().length, failed };
    },
  };
}
