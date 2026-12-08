// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ActivityEntrySchema, type ActivityEntry, type AiRecommendation } from '../domain';
import type { FootprintBasis } from './deriveAppView';
import { AI_RECOMMENDATIONS_DEBOUNCE_MS, useAiRecommendations, type AiRecommendationsState } from './useAiRecommendations';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const TS = '2025-03-01T09:00:00.000Z';
const car = (id: string, km: number, usageDate = '2025-03-01'): ActivityEntry =>
  ActivityEntrySchema.parse({
    id,
    category: 'transportation',
    reportingPeriod: 'day',
    quantity: km,
    unit: 'km',
    details: { mode: 'car_petrol', distanceKm: km, tripCount: 1 },
    createdAt: TS,
    updatedAt: TS,
    usageDate,
  });

const item = (kgPerDay: number): AiRecommendation => ({
  id: 'ai-transportation-take-the-bus',
  title: 'Take the bus',
  category: 'transportation',
  target: 'transportation.car_petrol',
  reductionShare: 0.3,
  estimatedSavingKgCo2e: kgPerDay * 0.3,
  explanation: 'Buses emit less per person than a car.',
});

/** A fetch stub that answers with `status` and `body` (a plain object, so no real streams are read). */
function stubFetch(status: number, body: (request: { profile: { activities: Array<{ kgCo2e: number }> } }) => unknown) {
  const f = vi.fn(async (_url: string, init: RequestInit) => {
    const request = JSON.parse(String(init.body));
    return { ok: status >= 200 && status < 300, status, json: async () => body(request) } as unknown as Response;
  });
  vi.stubGlobal('fetch', f);
  return f;
}
const okFetch = () => stubFetch(200, (req) => ({ recommendations: [item(req.profile.activities[0]!.kgCo2e)], basis: 'day' }));

let root: Root | null = null;
let host: HTMLDivElement | null = null;
let latest: AiRecommendationsState | null = null;

interface ProbeProps {
  entries: ActivityEntry[];
  basis?: FootprintBasis;
  enabled?: boolean;
  dismissedIds?: string[];
}
function Probe({ entries, basis = 'period', enabled = true, dismissedIds = [] }: ProbeProps) {
  latest = useAiRecommendations(entries, basis, enabled, dismissedIds);
  return null;
}

function render(props: ProbeProps) {
  if (!root) {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  }
  act(() => root!.render(<Probe {...props} />));
}
function unmount() {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
}
/** Advances fake time and lets the fetch promise chain settle. */
async function advance(ms: number) {
  await act(async () => {
    vi.advanceTimersByTime(ms);
    for (let i = 0; i < 10; i += 1) await Promise.resolve();
  });
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  latest = null;
});
afterEach(() => {
  unmount();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('useAiRecommendations', () => {
  it('waits 600 ms after the last change before asking, then returns the items', async () => {
    const f = okFetch();
    render({ entries: [car('a', 11)] });
    expect(latest!.status).toBe('loading');
    await advance(AI_RECOMMENDATIONS_DEBOUNCE_MS - 1);
    expect(f).not.toHaveBeenCalled();
    render({ entries: [car('a', 12)] });
    await advance(AI_RECOMMENDATIONS_DEBOUNCE_MS - 1);
    expect(f).not.toHaveBeenCalled();
    await advance(1);
    expect(f).toHaveBeenCalledTimes(1);
    const sent = JSON.parse(String(f.mock.calls[0]![1].body));
    expect(sent.profile.activities[0]).toEqual({ key: 'transportation.car_petrol', kgCo2e: 2.04, amount: 12, unit: 'km' });
    expect(latest).toEqual({ status: 'ready', items: [item(2.04)], reason: null });
  });

  it('caches answers by profile, so equal usage does not ask again', async () => {
    const f = okFetch();
    render({ entries: [car('a', 13)] });
    await advance(AI_RECOMMENDATIONS_DEBOUNCE_MS);
    expect(f).toHaveBeenCalledTimes(1);
    unmount();
    // Other ids, same usage: same profile key.
    render({ entries: [car('other-id', 13)] });
    expect(latest!.status).toBe('ready');
    await advance(AI_RECOMMENDATIONS_DEBOUNCE_MS * 2);
    expect(f).toHaveBeenCalledTimes(1);
  });

  it('skips the request when disabled or when nothing emits', async () => {
    const f = okFetch();
    render({ entries: [car('a', 14)], enabled: false });
    expect(latest).toEqual({ status: 'failed', items: [], reason: 'disabled' });
    render({ entries: [] });
    expect(latest).toEqual({ status: 'idle', items: [], reason: null });
    await advance(AI_RECOMMENDATIONS_DEBOUNCE_MS * 3);
    expect(f).not.toHaveBeenCalled();
  });

  it('reports a failure reason and does not cache it', async () => {
    const f = stubFetch(503, () => ({ error: 'AI service not configured' }));
    render({ entries: [car('a', 15)] });
    await advance(AI_RECOMMENDATIONS_DEBOUNCE_MS);
    expect(latest).toEqual({ status: 'failed', items: [], reason: 'not_configured' });
    unmount();
    render({ entries: [car('a', 15)] });
    expect(latest!.status).toBe('loading');
    await advance(AI_RECOMMENDATIONS_DEBOUNCE_MS);
    expect(f).toHaveBeenCalledTimes(2);
  });

  it('cancels a pending request on unmount', async () => {
    const f = okFetch();
    render({ entries: [car('a', 16)] });
    unmount();
    await advance(AI_RECOMMENDATIONS_DEBOUNCE_MS * 2);
    expect(f).not.toHaveBeenCalled();
  });

  it('sends dismissed AI slugs as avoid hints and divides by the logged days for the daily average', async () => {
    const f = okFetch();
    render({
      entries: [car('a', 10, '2025-03-01'), car('b', 30, '2025-03-02')],
      basis: 'dailyAverage',
      dismissedIds: ['ai-transportation-walk-short-trips', 'rec.transportation.carpool'],
    });
    await advance(AI_RECOMMENDATIONS_DEBOUNCE_MS);
    const sent = JSON.parse(String(f.mock.calls[0]![1].body));
    expect(sent.avoid).toEqual(['walk-short-trips']);
    expect(sent.profile.activities[0]).toEqual({ key: 'transportation.car_petrol', kgCo2e: 3.4, amount: 20, unit: 'km' });
  });
});
