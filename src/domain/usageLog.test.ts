import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { activityKeyOf } from './activityKey';
import { addDays, localDateKey } from './dateKey';
import { calculateFootprint, normalizePeriod, roundDisplay } from './emissionCalculator';
import { EMISSION_FACTOR_TABLE } from './emissionFactors';
import {
  ActivityEntrySchema,
  ELECTRICITY_SOURCES,
  REPORTING_PERIODS,
  TRANSPORT_MODES,
  WASTE_TYPES,
  type ActivityEntry,
  type ReportingPeriod,
} from './types';
import {
  averageDailyFootprint,
  groupByUsageDate,
  loggedDayCount,
  summarizeDays,
  usageDateOf,
  usageTotals,
} from './usageLog';

const TABLE = EMISSION_FACTOR_TABLE;
const TS = '2025-03-01T09:00:00.000Z';
const DAYS_IN: Record<ReportingPeriod, number> = { day: 1, week: 7, month: 30, year: 365 };
const EPS = 1e-9;

const factorOf = (entry: ActivityEntry): number =>
  TABLE.factors.find((f) => f.matchKey === activityKeyOf(entry))?.value ?? 0;

/** An entry's emissions per day, computed without the calculator. */
const perDayKg = (entry: ActivityEntry): number =>
  normalizePeriod(entry.quantity, entry.reportingPeriod, 'day') * factorOf(entry);

const grid = (id: string, over: Partial<ActivityEntry> = {}): ActivityEntry =>
  ActivityEntrySchema.parse({
    id,
    category: 'electricity',
    reportingPeriod: 'day',
    quantity: 10,
    unit: 'kWh',
    details: { sourceType: 'grid' },
    createdAt: TS,
    updatedAt: TS,
    ...over,
  });

const activityArb = fc.oneof(
  fc.record({
    category: fc.constant('electricity' as const),
    unit: fc.constant('kWh'),
    details: fc.record({ sourceType: fc.constantFrom(...ELECTRICITY_SOURCES) }),
  }),
  fc.record({
    category: fc.constant('transportation' as const),
    unit: fc.constant('km'),
    details: fc.record({
      mode: fc.constantFrom(...TRANSPORT_MODES),
      distanceKm: fc.integer({ min: 1, max: 400 }),
      tripCount: fc.integer({ min: 1, max: 12 }),
    }),
  }),
  fc.record({
    category: fc.constant('products' as const),
    unit: fc.constant('kg'),
    details: fc.record({ productType: fc.constantFrom('beef', 'poultry', 'vegetables', 'dairy', 'clothing' as const) }),
  }),
  fc.record({
    category: fc.constant('waste' as const),
    unit: fc.constant('kg'),
    details: fc.record({ wasteType: fc.constantFrom(...WASTE_TYPES) }),
  }),
);

/** Entries over up to 9 usage dates in March 2025, in any reporting period. */
const entriesArb: fc.Arbitrary<ActivityEntry[]> = fc
  .array(
    fc.record({
      activity: activityArb,
      reportingPeriod: fc.constantFrom(...REPORTING_PERIODS),
      quantity: fc.double({ min: 0.01, max: 5000, noNaN: true }),
      dayOffset: fc.integer({ min: 0, max: 8 }),
    }),
    { maxLength: 30 },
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

describe('usage date of an entry', () => {
  it('uses usageDate when present, else the local date it was created', () => {
    const lateEvening = grid('late', { createdAt: new Date(2025, 0, 31, 23, 30).toISOString() });
    const afterMidnight = grid('early', { createdAt: new Date(2025, 1, 1, 0, 15).toISOString() });
    const dated = grid('dated', { createdAt: new Date(2025, 1, 1, 0, 15).toISOString(), usageDate: '2025-01-30' });
    expect(usageDateOf(lateEvening)).toBe('2025-01-31');
    expect(usageDateOf(afterMidnight)).toBe('2025-02-01');
    expect(usageDateOf(dated)).toBe('2025-01-30');
  });

  it('groups entries without usageDate by their local createdAt, newest date first', () => {
    const a = grid('a', { createdAt: new Date(2025, 0, 31, 23, 30).toISOString() });
    const b = grid('b', { createdAt: new Date(2025, 1, 1, 0, 15).toISOString() });
    const c = grid('c', { createdAt: new Date(2025, 1, 1, 18, 0).toISOString() });
    const d = grid('d', { usageDate: '2025-01-30' });
    const groups = groupByUsageDate([a, b, d, c]);
    expect([...groups.keys()]).toEqual(['2025-02-01', '2025-01-31', '2025-01-30']);
    expect(groups.get('2025-02-01')!.map((e) => e.id)).toEqual(['b', 'c']);
    expect(groups.get('2025-01-31')!.map((e) => e.id)).toEqual(['a']);
  });

  it('dates any entry without usageDate by the local calendar day of createdAt', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 2000, max: 2090 }),
        fc.integer({ min: 0, max: 11 }),
        fc.integer({ min: 1, max: 28 }),
        fc.integer({ min: 0, max: 23 }),
        fc.integer({ min: 0, max: 59 }),
        (year, month, day, hour, minute) => {
          const at = new Date(year, month, day, hour, minute);
          const entry = grid('x', { createdAt: at.toISOString(), updatedAt: at.toISOString() });
          expect(usageDateOf(entry)).toBe(localDateKey(new Date(year, month, day, 12)));
          expect([...groupByUsageDate([entry]).keys()]).toEqual([usageDateOf(entry)]);
        },
      ),
    );
  });
});

describe('summarizeDays and loggedDayCount', () => {
  it('summarizes each logged day newest first with its per-day footprint', () => {
    const entries = [
      grid('a', { usageDate: '2025-03-01', quantity: 10 }),
      grid('b', { usageDate: '2025-03-03', quantity: 20 }),
      grid('c', { usageDate: '2025-03-01', quantity: 30 }),
    ];
    const days = summarizeDays(entries, TABLE);
    expect(days.map((d) => d.date)).toEqual(['2025-03-03', '2025-03-01']);
    expect(days[1]!.entries.map((e) => e.id)).toEqual(['a', 'c']);
    expect(days[1]!.footprint).toEqual(calculateFootprint([entries[0]!, entries[2]!], TABLE, 'day'));
    expect(days[1]!.footprint.totalKgCo2e).toBe(18);
    expect(loggedDayCount(entries)).toBe(2);
  });
});

describe('usage totals and projections', () => {
  it('is all zeros with 0 logged days when there are no entries', () => {
    expect(usageTotals([], TABLE)).toEqual({
      totalKgCo2e: 0,
      loggedDays: 0,
      firstDate: null,
      lastDate: null,
      entryCount: 0,
      categorySubtotals: { electricity: 0, transportation: 0, products: 0, waste: 0 },
      averageDailyKgCo2e: 0,
      projections: { day: 0, week: 0, month: 0, year: 0 },
    });
    expect(summarizeDays([], TABLE)).toEqual([]);
    expect(loggedDayCount([])).toBe(0);
    const average = averageDailyFootprint([], TABLE);
    expect(average.reportingPeriod).toBe('day');
    expect(average.totalKgCo2e).toBe(0);
    expect(average.entryResults).toEqual([]);
  });

  it('counts week, month and year entries at their per-day value', () => {
    // 10 kWh a day of grid electricity, recorded four ways on four days: 4.5 kg CO2e each day.
    const entries = [
      grid('day', { usageDate: '2025-03-01', reportingPeriod: 'day', quantity: 10 }),
      grid('week', { usageDate: '2025-03-02', reportingPeriod: 'week', quantity: 70 }),
      grid('month', { usageDate: '2025-03-03', reportingPeriod: 'month', quantity: 300 }),
      grid('year', { usageDate: '2025-03-04', reportingPeriod: 'year', quantity: 3650 }),
    ];
    for (const day of summarizeDays(entries, TABLE)) expect(day.footprint.totalKgCo2e).toBe(4.5);
    const totals = usageTotals(entries, TABLE);
    expect(totals).toMatchObject({ totalKgCo2e: 18, loggedDays: 4, firstDate: '2025-03-01', lastDate: '2025-03-04', entryCount: 4 });
    expect(totals.averageDailyKgCo2e).toBe(4.5);
    expect(totals.projections).toEqual({ day: 4.5, week: 31.5, month: 135, year: 1642.5 });
  });

  it('counts any entry at its per-day value on its usage date', () => {
    fc.assert(
      fc.property(entriesArb.filter((list) => list.length > 0), (entries) => {
        const entry = entries[0]!;
        const totals = usageTotals([entry], TABLE);
        expect(Math.abs(totals.totalKgCo2e - perDayKg(entry))).toBeLessThanOrEqual(0.05 + EPS);
        expect(totals.loggedDays).toBe(1);
        expect(totals.firstDate).toBe(entry.usageDate);
      }),
    );
  });

  it('total so far equals the sum of the day totals within 0.05 kg per day', () => {
    fc.assert(
      fc.property(entriesArb, (entries) => {
        const days = summarizeDays(entries, TABLE);
        const totals = usageTotals(entries, TABLE);
        const sumOfDays = days.reduce((sum, d) => sum + d.footprint.totalKgCo2e, 0);
        expect(totals.loggedDays).toBe(days.length);
        expect(totals.entryCount).toBe(entries.length);
        expect(Math.abs(totals.totalKgCo2e - sumOfDays)).toBeLessThanOrEqual(0.05 * days.length + EPS);
        const precise = entries.reduce((sum, e) => sum + perDayKg(e), 0);
        expect(Math.abs(totals.totalKgCo2e - precise)).toBeLessThanOrEqual(0.05 + 1e-6);
      }),
    );
  });

  it('projects 1, 7, 30 and 365 times the precise daily average', () => {
    fc.assert(
      fc.property(entriesArb.filter((list) => list.length > 0), (entries) => {
        const totals = usageTotals(entries, TABLE);
        const average = entries.reduce((sum, e) => sum + perDayKg(e), 0) / loggedDayCount(entries);
        expect(Math.abs(totals.averageDailyKgCo2e - average)).toBeLessThanOrEqual(0.05 + 1e-6);
        for (const period of REPORTING_PERIODS) {
          expect(Math.abs(totals.projections[period] - average * DAYS_IN[period])).toBeLessThanOrEqual(0.05 + 1e-6);
        }
        expect(totals.projections.day).toBe(totals.averageDailyKgCo2e);
      }),
    );
  });

  it('rounds the average once, not before projecting', () => {
    // 2.31 kg on one day and 0 on another: the average 1.155 kg a day projects to 421.6 kg a year
    // (365 x 1.155), not 438 kg (365 x a rounded 1.2).
    const entries = [
      grid('a', { usageDate: '2025-03-01', quantity: 5.1333333333 }),
      grid('b', { usageDate: '2025-03-02', details: { sourceType: 'solar' } }),
    ];
    const totals = usageTotals(entries, TABLE);
    expect(totals.loggedDays).toBe(2);
    expect(totals.projections.year).toBe(roundDisplay(((5.1333333333 * 0.45) / 2) * 365));
    expect(totals.projections.year).not.toBe(roundDisplay(totals.averageDailyKgCo2e * 365));
  });
});

describe('average daily footprint', () => {
  it('equals the day itself when only one day is logged', () => {
    fc.assert(
      fc.property(entriesArb, (entries) => {
        const oneDay = entries.map((e) => ({ ...e, usageDate: '2025-03-04' }));
        expect(averageDailyFootprint(oneDay, TABLE)).toEqual(calculateFootprint(oneDay, TABLE, 'day'));
        if (oneDay.length > 0) {
          const totals = usageTotals(oneDay, TABLE);
          expect(totals.averageDailyKgCo2e).toBe(totals.totalKgCo2e);
          expect(totals.firstDate).toBe('2025-03-04');
          expect(totals.lastDate).toBe('2025-03-04');
        }
      }),
    );
  });

  it('divides every value of the per-day footprint by the logged days and matches the totals', () => {
    fc.assert(
      fc.property(entriesArb.filter((list) => list.length > 0), (entries) => {
        const days = loggedDayCount(entries);
        const perDay = calculateFootprint(entries, TABLE, 'day');
        const average = averageDailyFootprint(entries, TABLE);
        const totals = usageTotals(entries, TABLE);
        expect(average.reportingPeriod).toBe('day');
        expect(average.totalKgCo2e).toBe(totals.averageDailyKgCo2e);
        expect(average.entryResults).toHaveLength(entries.length);
        average.entryResults.forEach((r, i) => {
          const source = perDay.entryResults[i]!;
          expect(r.entryId).toBe(source.entryId);
          expect(r.kgCo2ePrecise).toBeCloseTo(source.kgCo2ePrecise / days, 9);
          expect(r.kgCo2e).toBe(roundDisplay(r.kgCo2ePrecise));
        });
        for (const [category, kg] of Object.entries(totals.categorySubtotals)) {
          const averaged = average.categorySubtotals[category as keyof typeof totals.categorySubtotals];
          expect(Math.abs(averaged - kg / days)).toBeLessThanOrEqual(0.05 + 0.05 / days + 1e-6);
        }
      }),
    );
  });
});
