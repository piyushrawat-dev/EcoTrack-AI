import { describe, expect, it } from 'vitest';
import { createMemoryKeyValueStorage, createSyncQueue, remoteWins } from './syncQueue';
import type { ActivityEntry } from '../domain/types';

const entry = (id: string, updatedAt: string): ActivityEntry => ({
  id,
  category: 'waste',
  reportingPeriod: 'month',
  quantity: 1,
  unit: 'kg',
  details: { wasteType: 'landfill' },
  createdAt: '2025-01-01T00:00:00.000Z',
  updatedAt,
});

describe('syncQueue', () => {
  it('keeps a clearEntries op in its place between saves', async () => {
    const q = createSyncQueue('acc', createMemoryKeyValueStorage());
    q.enqueue({ kind: 'saveEntry', entry: entry('a', '2025-01-01T00:00:00.000Z'), updatedAt: '2025-01-01T00:00:00.000Z' });
    q.enqueue({ kind: 'clearEntries', updatedAt: '2025-01-02T00:00:00.000Z' });
    q.enqueue({ kind: 'saveEntry', entry: entry('c', '2025-01-03T00:00:00.000Z'), updatedAt: '2025-01-03T00:00:00.000Z' });
    expect(q.list().map((op) => op.kind)).toEqual(['saveEntry', 'clearEntries', 'saveEntry']);
    const seen: string[] = [];
    const r = await q.drain(async (op) => {
      seen.push(op.kind === 'saveEntry' ? op.entry.id : op.kind);
      return 'applied';
    });
    expect(seen).toEqual(['a', 'clearEntries', 'c']);
    expect(r).toMatchObject({ applied: 3, remaining: 0, failed: false });
  });

  it('drains in creation order', async () => {
    const q = createSyncQueue('acc', createMemoryKeyValueStorage());
    q.enqueue({ kind: 'saveEntry', entry: entry('a', '2025-01-01T00:00:00.000Z'), updatedAt: '2025-01-01T00:00:00.000Z' });
    q.enqueue({ kind: 'deleteEntry', id: 'b', updatedAt: '2025-01-02T00:00:00.000Z' });
    q.enqueue({ kind: 'saveEntry', entry: entry('c', '2025-01-03T00:00:00.000Z'), updatedAt: '2025-01-03T00:00:00.000Z' });
    const seen: string[] = [];
    const r = await q.drain(async (op) => {
      seen.push(op.kind === 'saveEntry' ? op.entry.id : op.kind === 'deleteEntry' ? op.id : 's');
      return 'applied';
    });
    expect(seen).toEqual(['a', 'b', 'c']);
    expect(r).toMatchObject({ applied: 3, remaining: 0, failed: false });
  });

  it('stops at the first failure and keeps the rest queued, per account', async () => {
    const storage = createMemoryKeyValueStorage();
    const q = createSyncQueue('acc', storage);
    q.enqueue({ kind: 'deleteEntry', id: '1', updatedAt: '2025-01-01T00:00:00.000Z' });
    q.enqueue({ kind: 'deleteEntry', id: '2', updatedAt: '2025-01-01T00:00:00.000Z' });
    const r = await q.drain(async () => {
      throw new Error('offline');
    });
    expect(r).toMatchObject({ failed: true, remaining: 2 });
    expect(createSyncQueue('acc', storage).list()).toHaveLength(2);
    expect(createSyncQueue('other', storage).list()).toHaveLength(0);
  });

  it('reports conflicts returned by the applier', async () => {
    const q = createSyncQueue('acc', createMemoryKeyValueStorage());
    q.enqueue({ kind: 'deleteEntry', id: '1', updatedAt: '2025-01-01T00:00:00.000Z' });
    const r = await q.drain(async () => 'conflict');
    expect(r.conflicts).toHaveLength(1);
    expect(r.applied).toBe(0);
  });

  it('later timestamp wins, compared as instants', () => {
    expect(remoteWins('2025-01-01T00:00:00.000Z', '2025-01-02T00:00:00.000Z')).toBe(true);
    expect(remoteWins('2025-01-02T00:00:00.000Z', '2025-01-01T00:00:00.000Z')).toBe(false);
    expect(remoteWins('2025-01-01T00:00:00.000Z', '2025-01-01T00:00:00.000Z')).toBe(false);
    expect(remoteWins('2025-01-01T00:00:00.000Z', '2025-01-01T01:00:00+00:00')).toBe(true);
  });
});
