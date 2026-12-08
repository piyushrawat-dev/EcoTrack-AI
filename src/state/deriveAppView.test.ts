import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  ActivityEntrySchema,
  CATEGORIES,
  EMISSION_FACTOR_TABLE,
  REPORTING_PERIODS,
  addDays,
  averageDailyFootprint,
  calculateFootprint,
  generateRecommendations,
  activityKeyOf,
  buildUsageProfile,
  loggedDayCount,
  normalizePeriod,
  projectAdoption,
  rankContributors,
  type ActivityEntry,
  type AiRecommendation,
} from '../domain';
import { deriveAppView, mergeRecommendations, type AiRecommendationsInput, type DeriveInput } from './deriveAppView';

const TABLE = EMISSION_FACTOR_TABLE;
const TS = '2025-03-01T09:00:00.000Z';

const activityArb = fc.oneof(
  fc.record({
    category: fc.constant('electricity' as const),
    unit: fc.constant('kWh'),
    details: fc.record({ sourceType: fc.constantFrom('grid', 'natural_gas', 'solar' as const) }),
  }),
  fc.record({
    category: fc.constant('transportation' as const),
    unit: fc.constant('km'),
    details: fc.record({
      mode: fc.constantFrom('car_petrol', 'car_diesel', 'bus', 'flight', 'motorcycle' as const),
      distanceKm: fc.integer({ min: 1, max: 300 }),
      tripCount: fc.integer({ min: 1, max: 6 }),
    }),
  }),
  fc.record({
    category: fc.constant('products' as const),
    unit: fc.constant('kg'),
    details: fc.record({ productType: fc.constantFrom('beef', 'dairy', 'clothing', 'vegetables' as const) }),
  }),
  fc.record({
    category: fc.constant('waste' as const),
    unit: fc.constant('kg'),
    details: fc.record({ wasteType: fc.constantFrom('landfill', 'recycled' as const) }),
  }),
);

/** Entries over up to 6 usage dates, recorded in any reporting period. */
const entriesArb: fc.Arbitrary<ActivityEntry[]> = fc
  .array(
    fc.record({
      activity: activityArb,
      reportingPeriod: fc.constantFrom(...REPORTING_PERIODS),
      quantity: fc.double({ min: 0.1, max: 2000, noNaN: true }),
      dayOffset: fc.integer({ min: 0, max: 5 }),
    }),
    { maxLength: 20 },
  )
  .map((items) =>
    items.map(({ activity, reportingPeriod, quantity, dayOffset }, i) =>
      ActivityEntrySchema.parse({
        id: `e${i}`,
        ...activity,
        reportingPeriod,
        quantity:
          activity.category === 'transportation' ? activity.details.distanceKm * activity.details.tripCount : quantity,
        usageDate: addDays('2025-03-01', dayOffset),
        createdAt: TS,
        updatedAt: TS,
      }),
    ),
  );

const input = (entries: ActivityEntry[], over: Partial<DeriveInput> = {}): DeriveInput => ({
  entries,
  period: 'month',
  categoryFilter: null,
  adoptedIds: [],
  dismissedIds: [],
  ...over,
});

describe('deriveAppView with the daily-average basis', () => {
  it('uses the average logged day as the footprint, and ranks from it', () => {
    fc.assert(
      fc.property(entriesArb, fc.constantFrom(...REPORTING_PERIODS), (entries, period) => {
        const view = deriveAppView(input(entries, { period, basis: 'dailyAverage' }));
        expect(view.footprint).toEqual(averageDailyFootprint(entries, TABLE));
        expect(view.footprint.reportingPeriod).toBe('day');
        expect(view.ranking).toEqual(rankContributors(view.footprint, entries));
      }),
    );
  });

  it('never estimates a rule-based saving above the targeted emissions of the average day', () => {
    fc.assert(
      fc.property(entriesArb, (entries) => {
        const view = deriveAppView(input(entries, { basis: 'dailyAverage' }));
        const averageKg = new Map(view.footprint.entryResults.map((r) => [r.entryId, r.kgCo2ePrecise]));
        for (const rec of view.recommendations) {
          const targeted = rec.targetEntryIds.reduce((sum, id) => sum + (averageKg.get(id) ?? 0), 0);
          expect(rec.estimatedSavingKgCo2e).toBeLessThanOrEqual(targeted + 1e-9);
          expect(rec.explanation).toContain('per day');
        }
        const all = deriveAppView(input(entries, { basis: 'dailyAverage', adoptedIds: view.recommendations.map((r) => r.id) }));
        expect(all.projection.savingKgCo2e).toBeLessThanOrEqual(all.footprint.totalKgCo2e + 1e-9);
        expect(all.projection.projectedKgCo2e).toBeGreaterThanOrEqual(0);
      }),
    );
  });
});

describe('deriveAppView with the period basis', () => {
  it('is unchanged: the default, and the same as calculating for the selected period', () => {
    fc.assert(
      fc.property(
        entriesArb,
        fc.constantFrom(...REPORTING_PERIODS),
        fc.constantFrom(null, ...CATEGORIES),
        (entries, period, categoryFilter) => {
          const base = input(entries, { period, categoryFilter });
          const byDefault = deriveAppView(base);
          expect(deriveAppView({ ...base, basis: 'period' })).toEqual(byDefault);
          const footprint = calculateFootprint(entries, TABLE, period);
          expect(byDefault.footprint).toEqual(footprint);
          expect(byDefault.ranking).toEqual(rankContributors(footprint, entries));
          expect(byDefault.recommendations).toEqual(generateRecommendations(footprint, entries, TABLE, []));
          // Usage dates do not change a period total.
          const undated = entries.map((e) => {
            const copy = { ...e };
            delete copy.usageDate;
            return copy;
          });
          expect(deriveAppView({ ...base, entries: undated }).footprint).toEqual(footprint);
        },
      ),
    );
  });
});

const fixed = (id: string, over: Record<string, unknown>): ActivityEntry =>
  ActivityEntrySchema.parse({ id, reportingPeriod: 'day', createdAt: TS, updatedAt: TS, usageDate: '2025-03-01', ...over });
const FIXED: ActivityEntry[] = [
  fixed('car', { category: 'transportation', quantity: 20, unit: 'km', details: { mode: 'car_petrol', distanceKm: 20, tripCount: 1 } }),
  fixed('grid', { category: 'electricity', quantity: 10, unit: 'kWh', details: { sourceType: 'grid' } }),
];
const aiItem = (target: string, category: AiRecommendation['category'], kgPerDay: number, share: number): AiRecommendation => ({
  id: `ai-${category}-cut-${target.split('.')[1]}`,
  title: `Cut ${target}`,
  category,
  target,
  reductionShare: share,
  estimatedSavingKgCo2e: kgPerDay * share,
  explanation: 'A plain explanation of the action.',
});
const CAR_ITEM = aiItem('transportation.car_petrol', 'transportation', 3.4, 0.3);
const GRID_ITEM = aiItem('electricity.grid', 'electricity', 4.5, 0.2);
const ready = (...items: AiRecommendation[]): AiRecommendationsInput => ({ status: 'ready', items, reason: null });
const options = (over: Partial<Parameters<typeof mergeRecommendations>[2]> = {}) => ({
  entries: FIXED,
  scale: 30,
  dismissedIds: [] as string[],
  adoptedIds: [] as string[],
  categoryFilter: null,
  ...over,
});

describe('mergeRecommendations', () => {
  const view = deriveAppView(input(FIXED, { period: 'month' }));

  it('prefers AI items, scaled to the period, and recomputes adopted ids and the projection', () => {
    const merged = mergeRecommendations(view, ready(GRID_ITEM, CAR_ITEM), options({ adoptedIds: [CAR_ITEM.id, view.recommendations[0]!.id] }));
    expect(merged.recommendationSource).toBe('ai');
    expect(merged.recommendationsLoading).toBe(false);
    expect(merged.aiFallbackReason).toBeNull();
    expect(merged.recommendations.map((r) => r.id)).toEqual([GRID_ITEM.id, CAR_ITEM.id]);
    expect(merged.recommendations[1]).toMatchObject({ targetEntryIds: ['car'], dismissed: false });
    expect(merged.recommendations[1]!.estimatedSavingKgCo2e).toBeCloseTo(3.4 * 0.3 * 30, 9);
    expect(merged.filteredRecommendations).toEqual(merged.recommendations);
    expect(merged.adoptedIds).toEqual([CAR_ITEM.id]);
    expect(merged.projection).toEqual(projectAdoption(view.footprint, [merged.recommendations[1]!]));
    expect(merged.footprint).toBe(view.footprint);
    expect(merged.ranking).toBe(view.ranking);
  });

  it('filters AI items by the selected category and leaves out dismissed ones', () => {
    const merged = mergeRecommendations(
      view,
      ready(GRID_ITEM, CAR_ITEM),
      options({ categoryFilter: 'electricity', dismissedIds: [CAR_ITEM.id] }),
    );
    expect(merged.recommendations.map((r) => r.id)).toEqual([GRID_ITEM.id]);
    expect(merged.filteredRecommendations.map((r) => r.id)).toEqual([GRID_ITEM.id]);
    const transportOnly = mergeRecommendations(view, ready(GRID_ITEM, CAR_ITEM), options({ categoryFilter: 'transportation' }));
    expect(transportOnly.filteredRecommendations.map((r) => r.id)).toEqual([CAR_ITEM.id]);
  });

  it('falls back to the rule-based list when every AI item is dismissed', () => {
    const merged = mergeRecommendations(view, ready(CAR_ITEM), options({ dismissedIds: [CAR_ITEM.id] }));
    expect(merged).toEqual({ ...view, recommendationSource: 'rules', recommendationsLoading: false, aiFallbackReason: null });
  });

  it('falls back with the reason when the request failed, and stays rule-based while loading', () => {
    const failed = mergeRecommendations(view, { status: 'failed', items: [], reason: 'not_configured' }, options());
    expect(failed).toEqual({ ...view, recommendationSource: 'rules', recommendationsLoading: false, aiFallbackReason: 'not_configured' });
    const loading = mergeRecommendations(view, { status: 'loading', items: [], reason: null }, options());
    expect(loading).toEqual({ ...view, recommendationSource: 'rules', recommendationsLoading: true, aiFallbackReason: null });
    const idle = mergeRecommendations(view, { status: 'idle', items: [], reason: null }, options());
    expect(idle.recommendationSource).toBe('rules');
  });

  it('never shows an AI saving above the targeted emissions of the footprint, in either basis', () => {
    fc.assert(
      fc.property(entriesArb, fc.constantFrom(...REPORTING_PERIODS), fc.boolean(), fc.double({ min: 0.05, max: 0.8, noNaN: true }), (entries, period, daily, share) => {
        const basis = daily ? ('dailyAverage' as const) : ('period' as const);
        const v = deriveAppView(input(entries, { period, basis }));
        const profile = buildUsageProfile(entries, daily ? loggedDayCount(entries) : 1);
        if (!profile) return;
        // What a valid server answer looks like: kg x share per activity.
        const items = profile.activities.map((a) =>
          aiItem(a.key, entries.find((e) => activityKeyOf(e) === a.key)!.category, a.kgCo2e, share),
        );
        const scale = daily ? 1 : normalizePeriod(1, 'day', period);
        const merged = mergeRecommendations(v, ready(...items), options({ entries, scale }));
        const kg = new Map(v.footprint.entryResults.map((r) => [r.entryId, r.kgCo2ePrecise]));
        for (const rec of merged.recommendations) {
          const targeted = rec.targetEntryIds.reduce((sum, id) => sum + (kg.get(id) ?? 0), 0);
          expect(rec.estimatedSavingKgCo2e).toBeLessThanOrEqual(targeted + 1e-9);
        }
        const all = mergeRecommendations(v, ready(...items), options({ entries, scale, adoptedIds: items.map((i) => i.id) }));
        expect(all.projection.projectedKgCo2e).toBeGreaterThanOrEqual(0);
      }),
    );
  });
});