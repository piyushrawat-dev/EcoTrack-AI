import type { EmissionFactorTable } from './emissionFactors';
import { CATEGORIES, type ActivityEntry, type Category, type ReportingPeriod } from './types';

export interface EntryEmissionResult {
  entryId: string;
  category: Category;
  /** Rounded to 1 decimal for display. */
  kgCo2e: number;
  /** Full precision, used internally. */
  kgCo2ePrecise: number;
  /** True if no matching emission factor exists. */
  excluded: boolean;
}

export interface Footprint {
  reportingPeriod: ReportingPeriod;
  /** Rounded once to 1 decimal from the full-precision sum. */
  totalKgCo2e: number;
  /** Each rounded once to 1 decimal from its full-precision sum. */
  categorySubtotals: Record<Category, number>;
  entryResults: EntryEmissionResult[];
  excludedEntryIds: string[];
  factorTableVersion: string;
}

const DAYS_PER_PERIOD: Record<ReportingPeriod, number> = {
  day: 1,
  week: 7,
  month: 30,
  year: 365,
};

/** Rounds to 1 decimal place (display precision). */
export function roundDisplay(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * Converts a quantity recorded per `fromPeriod` into the equivalent per `toPeriod`
 * using 7 days/week, 30 days/month, and 365 days/year.
 */
export function normalizePeriod(
  quantity: number,
  fromPeriod: ReportingPeriod,
  toPeriod: ReportingPeriod,
): number {
  if (fromPeriod === toPeriod) return quantity;
  return (quantity * DAYS_PER_PERIOD[toPeriod]) / DAYS_PER_PERIOD[fromPeriod];
}

function matchKeyFor(entry: ActivityEntry): string {
  switch (entry.category) {
    case 'electricity':
      return `electricity.${entry.details.sourceType}`;
    case 'transportation':
      return `transportation.${entry.details.mode}`;
    case 'products':
      return `products.${entry.details.productType}`;
    case 'waste':
      return `waste.${entry.details.wasteType}`;
  }
}

export function calculateFootprint(
  entries: ActivityEntry[],
  factorTable: EmissionFactorTable,
  targetPeriod: ReportingPeriod,
): Footprint {
  const factorsByKey = new Map(factorTable.factors.map((f) => [f.matchKey, f]));

  const preciseSubtotals: Record<Category, number> = {
    electricity: 0,
    transportation: 0,
    products: 0,
    waste: 0,
  };
  let preciseTotal = 0;
  const entryResults: EntryEmissionResult[] = [];
  const excludedEntryIds: string[] = [];

  for (const entry of entries) {
    const factor = factorsByKey.get(matchKeyFor(entry));
    if (!factor) {
      excludedEntryIds.push(entry.id);
      entryResults.push({
        entryId: entry.id,
        category: entry.category,
        kgCo2e: 0,
        kgCo2ePrecise: 0,
        excluded: true,
      });
      continue;
    }
    const normalized = normalizePeriod(entry.quantity, entry.reportingPeriod, targetPeriod);
    const precise = normalized * factor.value;
    preciseSubtotals[entry.category] += precise;
    preciseTotal += precise;
    entryResults.push({
      entryId: entry.id,
      category: entry.category,
      kgCo2e: roundDisplay(precise),
      kgCo2ePrecise: precise,
      excluded: false,
    });
  }

  const categorySubtotals = {} as Record<Category, number>;
  for (const c of CATEGORIES) categorySubtotals[c] = roundDisplay(preciseSubtotals[c]);

  return {
    reportingPeriod: targetPeriod,
    totalKgCo2e: roundDisplay(preciseTotal),
    categorySubtotals,
    entryResults,
    excludedEntryIds,
    factorTableVersion: factorTable.version,
  };
}
