import fc from 'fast-check';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  aiSlugOf,
  buildUsageProfile,
  fetchAiRecommendations,
  profileKey,
  toRecommendations,
  type AiRecommendation,
  type UsageProfile,
} from './aiRecommendations';
import { ActivityEntrySchema, REPORTING_PERIODS, type ActivityEntry } from './types';

const TS = '2025-03-01T09:00:00.000Z';

const entry = (over: Record<string, unknown>): ActivityEntry =>
  ActivityEntrySchema.parse({ reportingPeriod: 'day', createdAt: TS, updatedAt: TS, usageDate: '2025-03-01', ...over });

const car = (id: string, km: number, extra: Record<string, unknown> = {}) =>
  entry({ id, category: 'transportation', quantity: km, unit: 'km', details: { mode: 'car_petrol', distanceKm: km, tripCount: 1 }, ...extra });
const grid = (id: string, kWh: number, extra: Record<string, unknown> = {}) =>
  entry({ id, category: 'electricity', quantity: kWh, unit: 'kWh', details: { sourceType: 'grid' }, ...extra });

const entryArb: fc.Arbitrary<ActivityEntry> = fc
  .record({
    id: fc.string({ minLength: 1, maxLength: 12 }).map((s) => `id-${s}`),
    kind: fc.constantFrom('grid', 'solar', 'car_petrol', 'bus', 'beef', 'electronics', 'landfill'),
    quantity: fc.double({ min: 0.1, max: 5000, noNaN: true }),
    reportingPeriod: fc.constantFrom(...REPORTING_PERIODS),
    day: fc.integer({ min: 1, max: 28 }),
  })
  .map(({ id, kind, quantity, reportingPeriod, day }) => {
    const base = {
      id,
      reportingPeriod,
      quantity,
      createdAt: `2025-02-${String(day).padStart(2, '0')}T10:11:12.000Z`,
      updatedAt: `2025-02-${String(day).padStart(2, '0')}T11:12:13.000Z`,
      usageDate: `2025-02-${String(day).padStart(2, '0')}`,
    };
    switch (kind) {
      case 'grid':
      case 'solar':
        return ActivityEntrySchema.parse({ ...base, category: 'electricity', unit: 'kWh', details: { sourceType: kind } });
      case 'car_petrol':
      case 'bus':
        return ActivityEntrySchema.parse({
          ...base,
          category: 'transportation',
          unit: 'km',
          details: { mode: kind, distanceKm: quantity, tripCount: 1 },
        });
      case 'beef':
        return ActivityEntrySchema.parse({ ...base, category: 'products', unit: 'kg', details: { productType: 'beef' } });
      case 'electronics':
        return ActivityEntrySchema.parse({ ...base, category: 'products', unit: 'unit', details: { productType: 'electronics' } });
      default:
        return ActivityEntrySchema.parse({ ...base, category: 'waste', unit: 'kg', details: { wasteType: 'landfill' } });
    }
  });

describe('buildUsageProfile', () => {
  it('never carries an entry id, timestamp or usage date', () => {
    fc.assert(
      fc.property(fc.array(entryArb, { maxLength: 15 }), fc.integer({ min: 1, max: 9 }), (entries, divisor) => {
        const profile = buildUsageProfile(entries, divisor);
        if (profile === null) return;
        const json = JSON.stringify(profile);
        for (const e of entries) {
          expect(json).not.toContain(e.id);
          expect(json).not.toContain(e.createdAt);
          expect(json).not.toContain(e.updatedAt);
          expect(json).not.toContain(e.usageDate!);
        }
        expect(json).not.toMatch(/createdAt|updatedAt|usageDate|"id"/);
        expect(profile.activities.length).toBeGreaterThan(0);
        expect(profile.activities.length).toBeLessThanOrEqual(10);
      }),
    );
  });

  it('divides kg and amounts by the divisor', () => {
    fc.assert(
      fc.property(fc.array(entryArb, { minLength: 1, maxLength: 15 }), fc.integer({ min: 2, max: 9 }), (entries, divisor) => {
        const one = buildUsageProfile(entries, 1);
        const many = buildUsageProfile(entries, divisor);
        if (one === null) {
          expect(many).toBeNull();
          return;
        }
        if (many === null) {
          // Every activity rounds to 0 kg a day once divided.
          for (const a of one.activities) expect(a.kgCo2e / divisor).toBeLessThan(0.01);
          return;
        }
        expect(many!.totalKgCo2e).toBeCloseTo(one.totalKgCo2e / divisor, 1);
        for (const a of many!.activities) {
          const b = one.activities.find((x) => x.key === a.key)!;
          expect(a.kgCo2e).toBeCloseTo(b.kgCo2e / divisor, 1);
          expect(a.amount).toBeCloseTo(b.amount / divisor, 1);
          expect(a.unit).toBe(b.unit);
        }
      }),
    );
  });

  it('groups by activity key at the per-day value, sorted by kg, leaving out non-emitting activities', () => {
    const entries = [
      car('a', 20),
      car('b', 10, { reportingPeriod: 'week', quantity: 70, details: { mode: 'car_petrol', distanceKm: 70, tripCount: 1 } }),
      grid('c', 4),
      entry({ id: 'd', category: 'electricity', quantity: 30, unit: 'kWh', details: { sourceType: 'solar' } }),
    ];
    expect(buildUsageProfile(entries)).toEqual({
      totalKgCo2e: 6.9,
      categorySubtotals: { electricity: 1.8, transportation: 5.1, products: 0, waste: 0 },
      activities: [
        { key: 'transportation.car_petrol', kgCo2e: 5.1, amount: 30, unit: 'km' },
        { key: 'electricity.grid', kgCo2e: 1.8, amount: 4, unit: 'kWh' },
      ],
    });
  });

  it('is null when nothing emits', () => {
    expect(buildUsageProfile([])).toBeNull();
    expect(
      buildUsageProfile([entry({ id: 's', category: 'electricity', quantity: 5, unit: 'kWh', details: { sourceType: 'solar' } })]),
    ).toBeNull();
  });
});

describe('profileKey and aiSlugOf', () => {
  it('is stable for equal input and changes with the values or the avoid list', () => {
    const p = buildUsageProfile([car('a', 20)])!;
    expect(profileKey(p, ['x', 'y'])).toBe(profileKey(buildUsageProfile([car('z', 20)])!, ['y', 'x']));
    expect(profileKey(p, [])).not.toBe(profileKey(buildUsageProfile([car('a', 21)])!, []));
    expect(profileKey(p, [])).not.toBe(profileKey(p, ['x']));
  });

  it('takes the slug from an AI id', () => {
    expect(aiSlugOf('ai-transportation-take-the-bus')).toBe('take-the-bus');
  });
});

const profile: UsageProfile = buildUsageProfile([car('a', 20), grid('b', 10)])!;
const item: AiRecommendation = {
  id: 'ai-transportation-take-the-bus',
  title: 'Take the bus',
  category: 'transportation',
  target: 'transportation.car_petrol',
  reductionShare: 0.3,
  estimatedSavingKgCo2e: 3.4 * 0.3,
  explanation: 'Buses emit less per person than a car.',
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const fetchOf = (res: Response | (() => Promise<Response>)) =>
  vi.fn<typeof fetch>(async () => (typeof res === 'function' ? res() : res));

describe('fetchAiRecommendations', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('posts the profile and avoid list and returns the items on 200', async () => {
    const f = fetchOf(json(200, { recommendations: [{ ...item, extra: 'x' }], basis: 'day' }));
    expect(await fetchAiRecommendations(profile, ['walk-more'], f)).toEqual({ ok: true, items: [item] });
    const [url, init] = f.mock.calls[0]!;
    expect(url).toBe('/api/recommendations');
    expect(JSON.parse(String(init!.body))).toEqual({ profile, avoid: ['walk-more'] });
  });

  it('maps statuses, network errors, aborts and offline to typed reasons', async () => {
    const reason = async (f: typeof fetch, timeoutMs?: number) => {
      const r = await fetchAiRecommendations(profile, [], f, timeoutMs);
      return r.ok ? 'ok' : r.reason;
    };
    expect(await reason(fetchOf(json(503, { error: 'AI service not configured' })))).toBe('not_configured');
    expect(await reason(fetchOf(json(429, { error: 'Too many requests' })))).toBe('rate_limited');
    expect(await reason(fetchOf(json(502, { error: 'AI output invalid' })))).toBe('unavailable');
    expect(await reason(fetchOf(json(500, {})))).toBe('unavailable');
    expect(await reason(vi.fn<typeof fetch>(async () => Promise.reject(new TypeError('Failed to fetch'))))).toBe('unavailable');
    const hang = vi.fn<typeof fetch>(
      (_url, init) =>
        new Promise((_resolve, reject) =>
          init!.signal!.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError'))),
        ),
    );
    expect(await reason(hang, 10)).toBe('timeout');
    vi.stubGlobal('navigator', { onLine: false });
    const never = vi.fn<typeof fetch>();
    expect(await reason(never)).toBe('offline');
    expect(never).not.toHaveBeenCalled();
  });

  it('rejects malformed bodies as invalid output', async () => {
    const bad: unknown[] = [
      {},
      { recommendations: [] },
      { recommendations: 'x' },
      { recommendations: [{ ...item, id: 'rec.x' }] },
      { recommendations: [{ ...item, category: 'food' }] },
      { recommendations: [{ ...item, target: 'transportation.flight' }] },
      { recommendations: [{ ...item, estimatedSavingKgCo2e: 99 }] },
      { recommendations: [{ ...item, title: ' ' }] },
      { recommendations: [{ ...item, reductionShare: 'a' }] },
    ];
    for (const body of bad) {
      expect(await fetchAiRecommendations(profile, [], fetchOf(json(200, body)))).toEqual({ ok: false, reason: 'invalid_output' });
    }
    const notJson = fetchOf(new Response('<html>', { status: 200 }));
    expect(await fetchAiRecommendations(profile, [], notJson)).toEqual({ ok: false, reason: 'invalid_output' });
  });
});

describe('toRecommendations', () => {
  it('scales the per-day saving and targets every entry with the activity key', () => {
    const entries = [car('a', 20), grid('b', 10), car('c', 5)];
    const [rec] = toRecommendations([item], entries, 30);
    expect(rec).toEqual({
      id: item.id,
      title: item.title,
      explanation: item.explanation,
      category: 'transportation',
      estimatedSavingKgCo2e: item.estimatedSavingKgCo2e * 30,
      targetEntryIds: ['a', 'c'],
      dismissed: false,
    });
  });
});
