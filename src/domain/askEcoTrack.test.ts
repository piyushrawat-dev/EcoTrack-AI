import { describe, expect, it, vi } from 'vitest';
import { askEcoTrack, buildQnaContext, MAX_SENT_TURNS, type ChatTurn } from './askEcoTrack';
import type { ContributorRanking } from './contributorRanking';
import type { Footprint } from './emissionCalculator';
import type { Recommendation } from './recommendationEngine';

const footprint: Footprint = {
  reportingPeriod: 'month',
  totalKgCo2e: 100,
  categorySubtotals: { electricity: 60, transportation: 40, products: 0, waste: 0 },
  entryResults: [],
  excludedEntryIds: [],
  factorTableVersion: 'v1',
};
const ranking: ContributorRanking = {
  categories: [],
  topEntries: Array.from({ length: 7 }, (_, i) => ({
    kind: 'entry' as const,
    id: `entry-${i}`,
    label: `Electricity: grid ${i}`,
    kgCo2e: 10,
    percentOfTotal: 10,
  })),
};
const recs = [
  {
    id: 'r1',
    title: 'Switch to LED',
    explanation: 'x',
    category: 'electricity',
    estimatedSavingKgCo2e: 5.123,
    targetEntryIds: ['entry-0'],
    dismissed: false,
  },
] as Recommendation[];

const jsonResponse = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('buildQnaContext', () => {
  it('returns null when nothing is logged', () => {
    expect(buildQnaContext({ ...footprint, totalKgCo2e: 0 }, ranking, recs)).toBeNull();
  });

  it('sends totals, top 5 activity types and recommendation titles, never ids', () => {
    const ctx = buildQnaContext(footprint, ranking, recs)!;
    expect(ctx.topContributors).toHaveLength(5);
    expect(ctx.recommendations[0]).toEqual({ title: 'Switch to LED', category: 'electricity', estimatedSavingKgCo2e: 5.1 });
    expect(JSON.stringify(ctx)).not.toContain('entry-');
    expect(JSON.stringify(ctx)).not.toContain('r1');
  });
});

describe('askEcoTrack', () => {
  const history: ChatTurn[] = [{ role: 'user', content: 'Hi' }];

  it('returns the answer', async () => {
    const f = vi.fn(async () => jsonResponse(200, { answer: ' Hello ' }));
    expect(await askEcoTrack(history, null, f as unknown as typeof fetch)).toEqual({ ok: true, answer: 'Hello' });
  });

  it('trims history to the last turns, starting with the user', async () => {
    const long: ChatTurn[] = Array.from({ length: 13 }, (_, i) => ({
      role: i % 2 === 0 ? 'user' : 'assistant',
      content: `m${i}`,
    }));
    const f = vi.fn<typeof fetch>(async () => jsonResponse(200, { answer: 'ok' }));
    await askEcoTrack(long, null, f);
    const sent = JSON.parse(f.mock.calls[0]![1]!.body as string) as { messages: ChatTurn[] };
    expect(sent.messages.length).toBeLessThanOrEqual(MAX_SENT_TURNS);
    expect(sent.messages[0]!.role).toBe('user');
    expect(sent.messages.at(-1)!.content).toBe('m12');
  });

  it('maps errors to friendly messages and never throws', async () => {
    const r429 = await askEcoTrack(history, null, (async () => jsonResponse(429, {})) as unknown as typeof fetch);
    expect(r429).toMatchObject({ ok: false, message: expect.stringContaining('wait a minute') });
    const rFail = await askEcoTrack(history, null, (async () => {
      throw new Error('net');
    }) as unknown as typeof fetch);
    expect(rFail.ok).toBe(false);
    const rBad = await askEcoTrack(history, null, (async () => jsonResponse(200, {})) as unknown as typeof fetch);
    expect(rBad.ok).toBe(false);
  });
});
