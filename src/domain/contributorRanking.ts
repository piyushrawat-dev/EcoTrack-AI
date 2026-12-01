import type { Footprint } from './emissionCalculator';
import { CATEGORIES, type ActivityEntry, type Category } from './types';

export interface Contributor {
  kind: 'category' | 'entry';
  id: string;
  label: string;
  kgCo2e: number;
  percentOfTotal: number;
}

export interface ContributorRanking {
  /** Descending by kgCo2e, ties broken alphabetically by label. */
  categories: Contributor[];
  /** Descending by kgCo2e, ties broken alphabetically by label. */
  topEntries: Contributor[];
}

const EMPTY_RANKING: ContributorRanking = { categories: [], topEntries: [] };

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Human-readable name for a Category. */
export function categoryLabel(category: Category): string {
  return capitalize(category);
}

/** Human-readable name for an entry, e.g. "Transportation: car_petrol". */
export function entryLabel(entry: ActivityEntry): string {
  let detail: string;
  switch (entry.category) {
    case 'electricity':
      detail = entry.details.sourceType;
      break;
    case 'transportation':
      detail = entry.details.mode;
      break;
    case 'products':
      detail = entry.details.productType;
      break;
    case 'waste':
      detail = entry.details.wasteType;
      break;
  }
  return `${categoryLabel(entry.category)}: ${detail}`;
}

function compareContributors(
  a: { label: string; id: string; precise: number },
  b: { label: string; id: string; precise: number },
): number {
  if (a.precise !== b.precise) return b.precise - a.precise;
  if (a.label !== b.label) return a.label < b.label ? -1 : 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/**
 * Largest-remainder rounding to 0.1 percentage points. Returned values are
 * multiples of 0.1 that sum to exactly 100.0 (when total > 0).
 */
function largestRemainderPercents(values: number[], total: number): number[] {
  const TARGET_TENTHS = 1000;
  const raw = values.map((v) => (v / total) * TARGET_TENTHS);
  const floors = raw.map(Math.floor);
  let remaining = TARGET_TENTHS - floors.reduce((s, f) => s + f, 0);
  const order = raw
    .map((r, i) => ({ i, rem: r - (floors[i] ?? 0) }))
    .sort((a, b) => b.rem - a.rem || a.i - b.i);
  for (const { i } of order) {
    if (remaining <= 0) break;
    floors[i] = (floors[i] ?? 0) + 1;
    remaining -= 1;
  }
  return floors.map((t) => t / 10);
}

/**
 * Ranks Categories and entries by emissions (descending, alphabetical
 * tie-break). Returns empty rankings when the total footprint is 0.
 */
export function rankContributors(
  footprint: Footprint,
  entries: ActivityEntry[],
): ContributorRanking {
  const categoryPrecise = new Map<Category, number>(CATEGORIES.map((c) => [c, 0]));
  for (const result of footprint.entryResults) {
    if (result.excluded) continue;
    categoryPrecise.set(
      result.category,
      (categoryPrecise.get(result.category) ?? 0) + result.kgCo2ePrecise,
    );
  }
  const preciseTotal = [...categoryPrecise.values()].reduce((s, v) => s + v, 0);
  if (!(preciseTotal > 0)) return EMPTY_RANKING;

  const categoryRows = CATEGORIES.map((category) => ({
    id: category,
    label: categoryLabel(category),
    precise: categoryPrecise.get(category) ?? 0,
  })).sort(compareContributors);
  const categoryPercents = largestRemainderPercents(
    categoryRows.map((r) => r.precise),
    preciseTotal,
  );
  const categories: Contributor[] = categoryRows.map((row, i) => ({
    kind: 'category',
    id: row.id,
    label: row.label,
    kgCo2e: Math.round(row.precise * 10) / 10,
    percentOfTotal: categoryPercents[i] ?? 0,
  }));

  const entryById = new Map(entries.map((e) => [e.id, e]));
  const entryRows = footprint.entryResults
    .filter((r) => !r.excluded)
    .map((r) => {
      const entry = entryById.get(r.entryId);
      return {
        id: r.entryId,
        label: entry ? entryLabel(entry) : `${categoryLabel(r.category)}: ${r.entryId}`,
        precise: r.kgCo2ePrecise,
      };
    })
    .sort(compareContributors);
  const topEntries: Contributor[] = entryRows.map((row) => ({
    kind: 'entry',
    id: row.id,
    label: row.label,
    kgCo2e: Math.round(row.precise * 10) / 10,
    percentOfTotal: Math.round((row.precise / preciseTotal) * 1000) / 10,
  }));

  return { categories, topEntries };
}
