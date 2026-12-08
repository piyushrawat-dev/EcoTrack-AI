import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { createDataStore, DEFAULT_SETTINGS } from './dataStore';
import { LocalStorageBackend, MemoryBackend, type StorageLike } from './backends';
import type { ActivityEntry } from '../domain/types';

const TS = '2024-01-01T00:00:00.000Z';

const entryArb: fc.Arbitrary<ActivityEntry> = fc.record({
  id: fc.uuid(),
  reportingPeriod: fc.constantFrom('day', 'week', 'month', 'year' as const),
  quantity: fc.double({ min: 0.01, max: 100000, noNaN: true }),
  unit: fc.constant('kWh'),
  createdAt: fc.constant(TS),
  updatedAt: fc.constant(TS),
  category: fc.constant('electricity' as const),
  details: fc.record({ sourceType: fc.constantFrom('grid', 'solar', 'natural_gas' as const) }),
}) as fc.Arbitrary<ActivityEntry>;

function stubStorage(): StorageLike {
  const m = new Map<string, string>();
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, v),
    removeItem: (k) => void m.delete(k),
  };
}

const backends: [string, () => import('./backends').StorageBackend][] = [
  ['memory', () => new MemoryBackend()],
  ['localStorage', () => new LocalStorageBackend(stubStorage())],
];

describe.each(backends)('DataStore (%s backend)', (_name, make) => {
  // Feature: ecotrack-ai, Property 2: Entry CRUD round trip
  // **Validates: Requirements 1.9, 1.10, 7.1**
  it('round-trips save, edit, delete', async () => {
    await fc.assert(
      fc.asyncProperty(entryArb, fc.double({ min: 0.01, max: 1000, noNaN: true }), async (entry, newQty) => {
        const store = createDataStore(make());
        await store.saveEntry(entry);
        expect(await store.getEntries()).toEqual([entry]);
        const edited = { ...entry, quantity: newQty };
        await store.saveEntry(edited);
        expect(await store.getEntries()).toEqual([edited]);
        await store.deleteEntry(entry.id);
        expect(await store.getEntries()).toEqual([]);
      }),
      { numRuns: 50 },
    );
  });

  // Feature: ecotrack-ai, "Remove my usage data" empties the entries and keeps the settings
  // **Validates: Requirements 7.2**
  it('clearEntries removes every entry and keeps settings', async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(entryArb, { maxLength: 10 }), async (entries) => {
        const store = createDataStore(make());
        for (const e of entries) await store.saveEntry(e);
        const settings = { ...DEFAULT_SETTINGS, colorScheme: 'dark' as const, dismissedRecommendationIds: ['rec.a'] };
        await store.saveSettings(settings);
        await store.clearEntries();
        expect(await store.getEntries()).toEqual([]);
        expect(await store.getSettings()).toEqual(settings);
        // The store keeps working after a clear.
        if (entries[0]) {
          await store.saveEntry(entries[0]);
          expect(await store.getEntries()).toEqual([entries[0]]);
        }
      }),
      { numRuns: 30 },
    );
  });

  it('returns default settings and persists saved settings', async () => {
    const store = createDataStore(make());
    expect(await store.getSettings()).toEqual(DEFAULT_SETTINGS);
    const s = { ...DEFAULT_SETTINGS, reportingPeriod: 'year' as const, dismissedRecommendationIds: ['a'] };
    await store.saveSettings(s);
    expect(await store.getSettings()).toEqual(s);
  });

  it('rejects invalid entries on save', async () => {
    const store = createDataStore(make());
    await expect(store.saveEntry({ id: 'x' } as unknown as ActivityEntry)).rejects.toThrow(/Invalid entry/);
  });
});

describe('load-time validation', () => {
  // Feature: ecotrack-ai, Property 22: Invalid stored records are skipped and counted
  // **Validates: Requirements 7.7**
  it('skips and counts invalid records', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.uniqueArray(entryArb, { selector: (e) => e.id, maxLength: 8 }),
        fc.integer({ min: 0, max: 8 }),
        async (valid, invalidCount) => {
          const backend = new MemoryBackend();
          for (const e of valid) await backend.putEntryRecord(e.id, e);
          for (let i = 0; i < invalidCount; i++) {
            await backend.putEntryRecord(`bad-${i}`, { id: `bad-${i}`, category: 'electricity', quantity: -1 });
          }
          const { entries, skipped } = await createDataStore(backend).loadEntries();
          expect(skipped).toBe(invalidCount);
          expect(entries).toHaveLength(valid.length);
        },
      ),
      { numRuns: 50 },
    );
  });
});
