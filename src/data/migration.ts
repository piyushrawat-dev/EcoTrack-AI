import { localDateKey } from '../domain/dateKey';
import type { ActivityEntry } from '../domain/types';
import type { DataStore, UserSettings } from './dataStore';
import type { RemoteDataStore } from './remoteStore';

export interface MigrationPlan {
  entries: ActivityEntry[];
  settings?: UserSettings;
}

export interface MigrationResult {
  migratedCount: number;
  errors: string[];
}

export const MIGRATION_DECLINED_KEY = 'ecotrack-ai:migration-declined';

function hexToBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i += 1) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

const NAMESPACE = '6ba7b8109dad11d180b400c04fd430c8'; // RFC 4122 DNS namespace; any fixed value works.

/** Deterministic UUID v5 (SHA-1) so a re-run of the migration maps to the same remote ids. */
export async function uuidV5(name: string, namespaceHex: string = NAMESPACE): Promise<string> {
  const ns = hexToBytes(namespaceHex);
  const nameBytes = new TextEncoder().encode(name);
  const data = new Uint8Array(ns.length + nameBytes.length);
  data.set(ns);
  data.set(nameBytes, ns.length);
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-1', data)).slice(0, 16);
  hash[6] = (hash[6]! & 0x0f) | 0x50;
  hash[8] = (hash[8]! & 0x3f) | 0x80;
  const h = Array.from(hash, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** Returns null when the guest store holds nothing to migrate. */
export async function planMigration(localStore: DataStore): Promise<MigrationPlan | null> {
  const entries = await localStore.getEntries();
  if (entries.length === 0) return null;
  const settings = await localStore.getSettings().catch(() => undefined);
  return { entries, settings };
}

/**
 * Upserts guest entries into the signed-in store under deterministic ids. The guest store is
 * cleared only if every write succeeded, so a partial failure can be retried without duplicates.
 */
export async function runLocalDataMigration(
  plan: MigrationPlan,
  accountId: string,
  remoteStore: DataStore,
  localStore?: DataStore,
): Promise<MigrationResult> {
  const errors: string[] = [];
  let migratedCount = 0;
  for (const entry of plan.entries) {
    try {
      const id = await uuidV5(`${accountId}:${entry.id}`);
      // The daily log dates every entry; a guest entry is dated by the local day it was created.
      await remoteStore.saveEntry({ ...entry, id, usageDate: entry.usageDate ?? localDateKey(entry.createdAt) });
      migratedCount += 1;
    } catch (e) {
      errors.push(`${entry.id}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  if (errors.length === 0 && plan.settings) {
    try {
      await remoteStore.saveSettings(plan.settings);
    } catch (e) {
      errors.push(`settings: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  // A remote-backed store only queues writes, so confirm they reached the server before the guest copy goes.
  const syncable = remoteStore as Partial<RemoteDataStore>;
  if (errors.length === 0 && syncable.sync && syncable.getStatus) {
    try {
      await syncable.sync();
    } catch (e) {
      errors.push(`sync: ${e instanceof Error ? e.message : String(e)}`);
    }
    const pending = syncable.getStatus().pending;
    if (errors.length === 0 && pending > 0) errors.push(`sync: ${pending} write(s) not yet confirmed by the server`);
  }
  // Only the guest entries go; the guest settings stay on this device.
  if (errors.length === 0 && localStore) await localStore.clearEntries();
  return { migratedCount, errors };
}

export function isMigrationDeclined(storage: Pick<Storage, 'getItem'> = globalThis.localStorage): boolean {
  try {
    return storage.getItem(MIGRATION_DECLINED_KEY) === 'true';
  } catch {
    return false;
  }
}

/** Remembers "Not now" for this device. Local data is left untouched. */
export function declineMigration(storage: Pick<Storage, 'setItem'> = globalThis.localStorage): void {
  try {
    storage.setItem(MIGRATION_DECLINED_KEY, 'true');
  } catch {
    /* the prompt may reappear; no data is affected */
  }
}
