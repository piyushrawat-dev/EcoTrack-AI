import { describe, expect, it } from 'vitest';
import { buildExplainPayload, explainRecommendation } from './explainRecommendation';

const draft = { title: 'Switch to metro', category: 'transportation', estimatedSavingKgCo2e: 12.34, explanation: 'Rule text' };
const totals = { electricity: 1, transportation: 2, products: 3, waste: 4 };
const ok = { isOnline: () => true };

describe('explainRecommendation', () => {
  it('payload contains only totals and draft fields', () => {
    const p = buildExplainPayload({ ...draft, id: 'e1', name: 'Ann' } as never, { ...totals, email: 'a@b.c' } as never);
    expect(Object.keys(p).sort()).toEqual(['aggregatedTotals', 'draft']);
    expect(Object.keys(p.draft).sort()).toEqual(['category', 'estimatedSavingKgCo2e', 'title']);
    expect(Object.keys(p.aggregatedTotals).sort()).toEqual(['electricity', 'products', 'transportation', 'waste']);
  });

  it('returns AI text on success', async () => {
    const fetchImpl = (async () => new Response(JSON.stringify({ explanation: ' AI text ' }), { status: 200 })) as typeof fetch;
    expect(await explainRecommendation(draft, totals, { ...ok, fetchImpl })).toEqual({ explanation: 'AI text', source: 'ai' });
  });

  it('falls back on non-2xx, throw, timeout, and offline', async () => {
    const expected = { explanation: 'Rule text', source: 'rule_based' };
    const non2xx = (async () => new Response('x', { status: 500 })) as typeof fetch;
    const thrower = (async () => { throw new Error('net'); }) as typeof fetch;
    const hang = ((_u: string, init: RequestInit) =>
      new Promise((_r, rej) => init.signal?.addEventListener('abort', () => rej(new Error('abort'))))) as unknown as typeof fetch;
    expect(await explainRecommendation(draft, totals, { ...ok, fetchImpl: non2xx })).toEqual(expected);
    expect(await explainRecommendation(draft, totals, { ...ok, fetchImpl: thrower })).toEqual(expected);
    expect(await explainRecommendation(draft, totals, { ...ok, fetchImpl: hang, timeoutMs: 10 })).toEqual(expected);
    expect(await explainRecommendation(draft, totals, { isOnline: () => false, fetchImpl: thrower })).toEqual(expected);
  });
});
