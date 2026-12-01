import { openDB, type IDBPDatabase } from 'idb';

/**
 * Low-level persistence backend. Records are stored and returned as untyped values;
 * validation happens in the DataStore so every backend shares one validation path.
 */
export interface StorageBackend {
  readonly kind: 'indexeddb' | 'localstorage' | 'memory';
  getAllEntryRecords(): Promise<unknown[]>;
  putEntryRecord(id: string, record: unknown): Promise<void>;
  deleteEntryRecord(id: string): Promise<void>;
  getSettingsRecord(): Promise<unknown | undefined>;
  putSettingsRecord(record: unknown): Promise<void>;
  clearAll(): Promise<void>;
}

export const DB_NAME = 'ecotrack-ai';
export const DB_VERSION = 1;
const ENTRIES_STORE = 'entries';
const SETTINGS_STORE = 'settings';
const SETTINGS_KEY = 'user';

export const LS_ENTRIES_KEY = 'ecotrack-ai:entries';
export const LS_SETTINGS_KEY = 'ecotrack-ai:settings';

export class IndexedDbBackend implements StorageBackend {
  readonly kind = 'indexeddb' as const;
  private constructor(private readonly db: IDBPDatabase) {}

  static async open(name: string = DB_NAME): Promise<IndexedDbBackend> {
    const db = await openDB(name, DB_VERSION, {
      upgrade(database) {
        if (!database.objectStoreNames.contains(ENTRIES_STORE)) {
          database.createObjectStore(ENTRIES_STORE);
        }
        if (!database.objectStoreNames.contains(SETTINGS_STORE)) {
          database.createObjectStore(SETTINGS_STORE);
        }
      },
    });
    return new IndexedDbBackend(db);
  }

  getAllEntryRecords(): Promise<unknown[]> {
    return this.db.getAll(ENTRIES_STORE);
  }
  async putEntryRecord(id: string, record: unknown): Promise<void> {
    await this.db.put(ENTRIES_STORE, record, id);
  }
  async deleteEntryRecord(id: string): Promise<void> {
    await this.db.delete(ENTRIES_STORE, id);
  }
  getSettingsRecord(): Promise<unknown | undefined> {
    return this.db.get(SETTINGS_STORE, SETTINGS_KEY);
  }
  async putSettingsRecord(record: unknown): Promise<void> {
    await this.db.put(SETTINGS_STORE, record, SETTINGS_KEY);
  }
  async clearAll(): Promise<void> {
    const tx = this.db.transaction([ENTRIES_STORE, SETTINGS_STORE], 'readwrite');
    await Promise.all([tx.objectStore(ENTRIES_STORE).clear(), tx.objectStore(SETTINGS_STORE).clear(), tx.done]);
  }
}

/** Minimal Storage shape so tests can inject a stub. */
export type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export class LocalStorageBackend implements StorageBackend {
  readonly kind = 'localstorage' as const;
  constructor(private readonly storage: StorageLike) {}

  private readEntries(): Record<string, unknown> {
    const raw = this.storage.getItem(LS_ENTRIES_KEY);
    if (raw === null) return {};
    try {
      const parsed: unknown = JSON.parse(raw);
      return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : {};
    } catch {
      return {};
    }
  }

  async getAllEntryRecords(): Promise<unknown[]> {
    return Object.values(this.readEntries());
  }
  async putEntryRecord(id: string, record: unknown): Promise<void> {
    const all = this.readEntries();
    all[id] = record;
    this.storage.setItem(LS_ENTRIES_KEY, JSON.stringify(all));
  }
  async deleteEntryRecord(id: string): Promise<void> {
    const all = this.readEntries();
    delete all[id];
    this.storage.setItem(LS_ENTRIES_KEY, JSON.stringify(all));
  }
  async getSettingsRecord(): Promise<unknown | undefined> {
    const raw = this.storage.getItem(LS_SETTINGS_KEY);
    if (raw === null) return undefined;
    try {
      return JSON.parse(raw);
    } catch {
      return undefined;
    }
  }
  async putSettingsRecord(record: unknown): Promise<void> {
    this.storage.setItem(LS_SETTINGS_KEY, JSON.stringify(record));
  }
  async clearAll(): Promise<void> {
    this.storage.removeItem(LS_ENTRIES_KEY);
    this.storage.removeItem(LS_SETTINGS_KEY);
  }
}

/** In-memory backend, used for tests and as a last resort when nothing else is available. */
export class MemoryBackend implements StorageBackend {
  readonly kind = 'memory' as const;
  private entries = new Map<string, unknown>();
  private settings: unknown | undefined;

  async getAllEntryRecords(): Promise<unknown[]> {
    return [...this.entries.values()];
  }
  async putEntryRecord(id: string, record: unknown): Promise<void> {
    this.entries.set(id, record);
  }
  async deleteEntryRecord(id: string): Promise<void> {
    this.entries.delete(id);
  }
  async getSettingsRecord(): Promise<unknown | undefined> {
    return this.settings;
  }
  async putSettingsRecord(record: unknown): Promise<void> {
    this.settings = record;
  }
  async clearAll(): Promise<void> {
    this.entries.clear();
    this.settings = undefined;
  }
}

/** Opens IndexedDB if available, otherwise falls back to localStorage. */
export async function openDefaultBackend(): Promise<StorageBackend> {
  if (typeof indexedDB !== 'undefined') {
    try {
      return await IndexedDbBackend.open();
    } catch {
      // fall through to localStorage
    }
  }
  if (typeof localStorage !== 'undefined') {
    try {
      const probe = '__ecotrack_probe__';
      localStorage.setItem(probe, '1');
      localStorage.removeItem(probe);
      return new LocalStorageBackend(localStorage);
    } catch {
      // localStorage blocked
    }
  }
  throw new DataStoreUnavailableError();
}

export class DataStoreUnavailableError extends Error {
  constructor() {
    super('No persistent storage is available (IndexedDB and localStorage both failed).');
    this.name = 'DataStoreUnavailableError';
  }
}
