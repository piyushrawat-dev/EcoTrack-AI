import { compareDateKeys, localDateKey } from './dateKey';
import { calculateFootprint, normalizePeriod, roundDisplay, type Footprint } from './emissionCalculator';
import type { EmissionFactorTable } from './emissionFactors';
import { CATEGORIES, REPORTING_PERIODS, type ActivityEntry, type Category, type ReportingPeriod } from './types';

/**
 * The signed-in usage log: entries grouped by the calendar day they are for. Every entry counts at its
 * per-day value on its usage date (an entry recorded per week, month or year counts as 1/7, 1/30 or
 * 1/365 of it, the calculator's rule), so all math here runs through calculateFootprint(..., 'day').
 */

/** One logged day: its date, its entries and its footprint. */
export interface UsageDay {
  /** Date key, `YYYY-MM-DD`. */
  date: string;
  entries: ActivityEntry[];
  /** calculateFootprint(entries, table, 'day'). */
  footprint: Footprint;
}

export interface UsageTotals {
  /** Total so far: the sum of every logged day's footprint, at full precision, rounded once to 0.1 kg. */
  totalKgCo2e: number;
  /** Distinct usage dates with at least one entry. */
  loggedDays: number;
  /** Oldest and newest usage dates, or null when there are no entries. */
  firstDate: string | null;
  lastDate: string | null;
  entryCount: number;
  /** Each the precise sum over all days for that category, rounded once. */
  categorySubtotals: Record<Category, number>;
  /** The projection basis: precise total divided by the logged days, rounded once. 0 without entries. */
  averageDailyKgCo2e: number;
  /** "If you keep this up": the precise daily average times 1, 7, 30 and 365, each rounded once. */
  projections: Record<ReportingPeriod, number>;
}

interface PreciseSums {
  total: number;
  byCategory: Record<Category, number>;
}

/** The calendar day an entry is for: its usage date, else the local date it was created on. */
export function usageDateOf(entry: ActivityEntry): string {
  return entry.usageDate ?? localDateKey(entry.createdAt);
}

/** Entries by usage date, newest date first. Within a day, entries keep their input order. */
export function groupByUsageDate(entries: ActivityEntry[]): Map<string, ActivityEntry[]> {
  const byDate = new Map<string, ActivityEntry[]>();
  for (const entry of entries) {
    const date = usageDateOf(entry);
    const list = byDate.get(date);
    if (list) list.push(entry);
    else byDate.set(date, [entry]);
  }
  return new Map([...byDate].sort(([a], [b]) => compareDateKeys(b, a)));
}

/** One summary per logged day, newest first. */
export function summarizeDays(entries: ActivityEntry[], table: EmissionFactorTable): UsageDay[] {
  return [...groupByUsageDate(entries)].map(([date, dayEntries]) => ({
    date,
    entries: dayEntries,
    footprint: calculateFootprint(dayEntries, table, 'day'),
  }));
}

/** The number of distinct usage dates with at least one entry. */
export function loggedDayCount(entries: ActivityEntry[]): number {
  return new Set(entries.map(usageDateOf)).size;
}

/**
 * Full-precision sums of a footprint's entry results, added in entry order exactly as the calculator
 * adds them. Over a 'day' footprint of all entries this equals the sum of the per-day footprints.
 */
function preciseSums(footprint: Footprint): PreciseSums {
  const byCategory: Record<Category, number> = { electricity: 0, transportation: 0, products: 0, waste: 0 };
  let total = 0;
  for (const result of footprint.entryResults) {
    if (result.excluded) continue;
    byCategory[result.category] += result.kgCo2ePrecise;
    total += result.kgCo2ePrecise;
  }
  return { total, byCategory };
}

function roundedSubtotals(byCategory: Record<Category, number>, divisor = 1): Record<Category, number> {
  const out = {} as Record<Category, number>;
  for (const c of CATEGORIES) out[c] = roundDisplay(byCategory[c] / divisor);
  return out;
}

/**
 * The footprint of an average logged day (reportingPeriod 'day'): every precise value of the per-day
 * footprint of all entries divided by the number of logged days, then rounded once. Ranking and the
 * recommendation engine can use it like any other footprint. Without entries it is all zeros.
 */
export function averageDailyFootprint(entries: ActivityEntry[], table: EmissionFactorTable): Footprint {
  const perDay = calculateFootprint(entries, table, 'day');
  const days = loggedDayCount(entries);
  if (days === 0) return perDay;
  const sums = preciseSums(perDay);
  return {
    ...perDay,
    totalKgCo2e: roundDisplay(sums.total / days),
    categorySubtotals: roundedSubtotals(sums.byCategory, days),
    entryResults: perDay.entryResults.map((r) =>
      r.excluded ? r : { ...r, kgCo2e: roundDisplay(r.kgCo2ePrecise / days), kgCo2ePrecise: r.kgCo2ePrecise / days },
    ),
  };
}

/** Total so far, the projection basis and the projections for the signed-in usage log. */
export function usageTotals(entries: ActivityEntry[], table: EmissionFactorTable): UsageTotals {
  const sums = preciseSums(calculateFootprint(entries, table, 'day'));
  const dates = [...new Set(entries.map(usageDateOf))].sort(compareDateKeys);
  const loggedDays = dates.length;
  const average = loggedDays > 0 ? sums.total / loggedDays : 0;
  const projections = {} as Record<ReportingPeriod, number>;
  for (const period of REPORTING_PERIODS) projections[period] = roundDisplay(normalizePeriod(average, 'day', period));
  return {
    totalKgCo2e: roundDisplay(sums.total),
    loggedDays,
    firstDate: dates[0] ?? null,
    lastDate: dates[loggedDays - 1] ?? null,
    entryCount: entries.length,
    categorySubtotals: roundedSubtotals(sums.byCategory),
    averageDailyKgCo2e: roundDisplay(average),
    projections,
  };
}
