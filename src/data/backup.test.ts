import { describe, it, expect } from 'vitest';
import { createDataStore } from './dataStore';
import { MemoryBackend } from './backends';
import { parseBackup, printBackup } from './backup';
import type { ActivityEntry } from '../domain/types';

const TS = '2024-01-01T00:00:00.000Z';
const entry: ActivityEntry = {
  id: 'a1',
  category: 'electricity',
  reportingPeriod: 'month',
  quantity: 120,
  unit: 'kWh',
  createdAt: TS,
  updatedAt: TS,
  details: { sourceType: 'grid' },
};

describe('backup export/import', () => {
  it('exports with schema version and round-trips through print and import', async () => {
    const a = createDataStore(new MemoryBackend());
    await a.saveEntry(entry);
    const backup = await a.exportBackup();
    expect(backup.schemaVersion).toBe(1);
    const b = createDataStore(new MemoryBackend());
    const res = await b.importBackup(printBackup(backup));
    expect(res).toEqual({ imported: 1, skipped: 0, errors: [] });
    expect(await b.getEntries()).toEqual([entry]);
  });

  it('rejects invalid JSON and schema violations without partial import', async () => {
    expect(parseBackup('{nope')).toMatchObject({ ok: false });
    const store = createDataStore(new MemoryBackend());
    const bad = { schemaVersion: 1, exportedAt: TS, entries: [entry, { ...entry, id: 'a2', quantity: -1 }] };
    const res = await store.importBackup(bad);
    expect(res.imported).toBe(0);
    expect(res.errors[0]).toContain('entries.1.quantity');
    expect(await store.getEntries()).toEqual([]);
  });
});
