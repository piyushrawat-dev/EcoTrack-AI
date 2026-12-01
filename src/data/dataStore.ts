import { z } from 'zod';
import {
  ActivityEntrySchema,
  ReportingPeriodSchema,
  type ActivityEntry,
  type BackupFile,
} from '../domain/types';
import { createBackup, parseBackup } from './backup';
import { openDefaultBackend, type StorageBackend } from './backends';

export const UserSettingsSchema = z.object({
  reportingPeriod: ReportingPeriodSchema,
  colorScheme: z.enum(['light', 'dark', 'system']),
  dismissedRecommendationIds: z.array(z.string()),
  aiExplanationsEnabled: z.boolean(),
});

export type UserSettings = z.infer<typeof UserSettingsSchema>;

export const DEFAULT_SETTINGS: UserSettings = {
  reportingPeriod: 'month',
  colorScheme: 'system',
  dismissedRecommendationIds: [],
  aiExplanationsEnabled: true,
};

export interface LoadEntriesResult {
  entries: ActivityEntry[];
  /** Number of stored records that failed schema validation and were skipped (Req 7.7). */
  skipped: number;
}

/** Typed error surfaced when a read/write fails, so the UI can show a retry action (Req 6.9). */
export class DataStoreError extends Error {
  constructor(
    readonly operation: string,
    readonly causeError: unknown,
  ) {
    super(
      `Data store operation "${operation}" failed: ${
        causeError instanceof Error ? causeError.message : String(causeError)
      }`,
    );
    this.name = 'DataStoreError';
  }
}

/** Raised by saveEntry/saveSettings when the value does not satisfy its schema. */
export class DataStoreValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DataStoreValidationError';
  }
}

export interface ImportBackupResult {
  imported: number;
  skipped: number;
  errors: string[];
}

export interface DataStore {
  getEntries(): Promise<ActivityEntry[]>;
  /** Like getEntries but also reports how many invalid records were skipped. */
  loadEntries(): Promise<LoadEntriesResult>;
  saveEntry(entry: ActivityEntry): Promise<void>;
  deleteEntry(id: string): Promise<void>;
  getSettings(): Promise<UserSettings>;
  saveSettings(settings: UserSettings): Promise<void>;
  deleteAllData(): Promise<void>;
  exportBackup(): Promise<BackupFile>;
  /**
   * Accepts backup JSON text or a decoded object. The whole file is validated before any write;
   * if invalid, nothing is imported and `errors` holds the first failure (Req 8.2, 8.3).
   */
  importBackup(input: BackupFile | string | unknown): Promise<ImportBackupResult>;
}

async function guard<T>(operation: string, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    if (error instanceof DataStoreValidationError) throw error;
    throw new DataStoreError(operation, error);
  }
}

export function createDataStore(backend: StorageBackend): DataStore {
  const loadEntries = (): Promise<LoadEntriesResult> =>
    guard('loadEntries', async () => {
      const records = await backend.getAllEntryRecords();
      const entries: ActivityEntry[] = [];
      let skipped = 0;
      for (const record of records) {
        const parsed = ActivityEntrySchema.safeParse(record);
        if (parsed.success) entries.push(parsed.data);
        else skipped += 1;
      }
      return { entries, skipped };
    });

  const getEntries = async () => (await loadEntries()).entries;

  return {
    loadEntries,
    getEntries,
    saveEntry(entry) {
      return guard('saveEntry', async () => {
        const parsed = ActivityEntrySchema.safeParse(entry);
        if (!parsed.success) {
          throw new DataStoreValidationError(`Invalid entry: ${parsed.error.issues[0]?.message ?? 'unknown'}`);
        }
        await backend.putEntryRecord(parsed.data.id, parsed.data);
      });
    },
    deleteEntry(id) {
      return guard('deleteEntry', () => backend.deleteEntryRecord(id));
    },
    getSettings() {
      return guard('getSettings', async () => {
        const parsed = UserSettingsSchema.safeParse(await backend.getSettingsRecord());
        return parsed.success ? parsed.data : { ...DEFAULT_SETTINGS, dismissedRecommendationIds: [] };
      });
    },
    saveSettings(settings) {
      return guard('saveSettings', async () => {
        const parsed = UserSettingsSchema.safeParse(settings);
        if (!parsed.success) {
          throw new DataStoreValidationError(
            `Invalid settings: ${parsed.error.issues[0]?.message ?? 'unknown'}`,
          );
        }
        await backend.putSettingsRecord(parsed.data);
      });
    },
    deleteAllData() {
      return guard('deleteAllData', () => backend.clearAll());
    },
    async exportBackup() {
      return createBackup(await getEntries());
    },
    importBackup(input) {
      return guard('importBackup', async () => {
        const result = parseBackup(input);
        if (!result.ok) return { imported: 0, skipped: 0, errors: [result.error] };
        // Every record is validated before the first write, so a rejected file changes nothing.
        for (const entry of result.file.entries) {
          await backend.putEntryRecord(entry.id, entry);
        }
        return { imported: result.file.entries.length, skipped: 0, errors: [] };
      });
    },
  };
}

/** Creates a DataStore on IndexedDB, falling back to localStorage when IndexedDB is unavailable. */
export async function openDataStore(): Promise<DataStore> {
  return createDataStore(await openDefaultBackend());
}
