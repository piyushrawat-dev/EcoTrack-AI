import type { ZodIssue } from 'zod';
import {
  BACKUP_SCHEMA_VERSION,
  BackupFileSchema,
  type ActivityEntry,
  type BackupFile,
} from '../domain/types';

export type ParseBackupResult = { ok: true; file: BackupFile } | { ok: false; error: string };

function describeIssue(issue: ZodIssue): string {
  const path = issue.path.length > 0 ? issue.path.join('.') : '(root)';
  return `${path}: ${issue.message}`;
}

/** Builds a backup object from entries, stamped with the current schema version (Req 8.1). */
export function createBackup(entries: ActivityEntry[], now: Date = new Date()): BackupFile {
  return {
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt: now.toISOString(),
    entries,
  };
}

/** Pretty_Printer: formats a backup file as JSON text (Req 8.4). */
export function printBackup(file: BackupFile): string {
  return JSON.stringify(file, null, 2);
}

/**
 * Parses and validates backup text or an already-decoded value against the shared schema.
 * On failure the error names the first validation failure (Req 8.3).
 */
export function parseBackup(input: unknown): ParseBackupResult {
  let value = input;
  if (typeof input === 'string') {
    try {
      value = JSON.parse(input);
    } catch (e) {
      return {
        ok: false,
        error: `Invalid JSON: ${e instanceof Error ? e.message : 'unable to parse file'}`,
      };
    }
  }
  const parsed = BackupFileSchema.safeParse(value);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return { ok: false, error: `Invalid backup file: ${first ? describeIssue(first) : 'unknown error'}` };
  }
  if (parsed.data.schemaVersion > BACKUP_SCHEMA_VERSION) {
    return {
      ok: false,
      error: `Invalid backup file: schemaVersion: ${parsed.data.schemaVersion} is newer than supported version ${BACKUP_SCHEMA_VERSION}`,
    };
  }
  return { ok: true, file: parsed.data };
}

/**
 * Generates the backup file on the device and triggers a download. Uses a Blob and an object
 * URL only; no network request is made (Req 7.5).
 */
export function downloadBackup(file: BackupFile, filename = 'ecotrack-backup.json'): void {
  const blob = new Blob([printBackup(file)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
