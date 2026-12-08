import { rankContributors, type Contributor } from '../domain/contributorRanking';
import { calculateFootprint } from '../domain/emissionCalculator';
import { EMISSION_FACTOR_TABLE } from '../domain/emissionFactors';
import { CATEGORIES, type ActivityEntry, type Category, type ReportingPeriod } from '../domain/types';

/** How many individual entries are kept in `topContributors.entries`. */
export const SNAPSHOT_TOP_ENTRIES = 5;

export interface SnapshotContributor {
  id: string;
  label: string;
  kgCo2e: number;
  percentOfTotal: number;
}

/**
 * A computed footprint for one reporting period on one day. Signed-in snapshots describe one usage date:
 * reporting period 'day', snapshotDate = that usage date, computed from that date's entries.
 */
export interface FootprintSnapshot {
  reportingPeriod: ReportingPeriod;
  /** Calendar day, `YYYY-MM-DD`. Together with the period it identifies the stored row. */
  snapshotDate: string;
  totalKgCo2e: number;
  categorySubtotals: Record<Category, number>;
  topContributors: { categories: SnapshotContributor[]; entries: SnapshotContributor[] };
  entryCount: number;
  excludedEntryCount: number;
  factorTableVersion: string;
  /** ISO time of the computation. */
  capturedAt: string;
}

/** Database shape of `public.footprint_snapshots` (created_at is set by the database default). */
export interface SnapshotRow {
  account_id: string;
  reporting_period: string;
  snapshot_date: string;
  total_kg_co2e: number | string;
  category_subtotals: unknown;
  top_contributors: unknown;
  entry_count: number;
  excluded_entry_count: number;
  factor_table_version: string;
  updated_at: string;
}

const slim = (c: Contributor): SnapshotContributor => ({
  id: c.id,
  label: c.label,
  kgCo2e: c.kgCo2e,
  percentOfTotal: c.percentOfTotal,
});

/**
 * Computes the footprint of `entries` for `period` with the current factor table. Pure.
 * `snapshotDate` defaults to the UTC day of `capturedAt`.
 */
export function buildSnapshot(
  entries: ActivityEntry[],
  period: ReportingPeriod,
  capturedAt: string,
  snapshotDate: string = capturedAt.slice(0, 10),
): FootprintSnapshot {
  const footprint = calculateFootprint(entries, EMISSION_FACTOR_TABLE, period);
  const ranking = rankContributors(footprint, entries);
  return {
    reportingPeriod: period,
    snapshotDate,
    totalKgCo2e: footprint.totalKgCo2e,
    categorySubtotals: { ...footprint.categorySubtotals },
    topContributors: {
      categories: ranking.categories.map(slim),
      entries: ranking.topEntries.slice(0, SNAPSHOT_TOP_ENTRIES).map(slim),
    },
    entryCount: entries.length,
    excludedEntryCount: footprint.excludedEntryIds.length,
    factorTableVersion: footprint.factorTableVersion,
    capturedAt,
  };
}

export function snapshotToRow(s: FootprintSnapshot, accountId: string): SnapshotRow {
  return {
    account_id: accountId,
    reporting_period: s.reportingPeriod,
    snapshot_date: s.snapshotDate,
    total_kg_co2e: s.totalKgCo2e,
    category_subtotals: s.categorySubtotals,
    top_contributors: s.topContributors,
    entry_count: s.entryCount,
    excluded_entry_count: s.excludedEntryCount,
    factor_table_version: s.factorTableVersion,
    updated_at: s.capturedAt,
  };
}

const PERIODS: readonly string[] = ['day', 'week', 'month', 'year'];

/** Returns null when the row is malformed, so one bad row never breaks a history list. */
export function rowToSnapshot(row: SnapshotRow): FootprintSnapshot | null {
  if (!PERIODS.includes(row.reporting_period)) return null;
  const total = Number(row.total_kg_co2e);
  const subtotals = row.category_subtotals as Record<string, unknown> | null;
  const top = row.top_contributors as { categories?: unknown; entries?: unknown } | null;
  if (!Number.isFinite(total) || !subtotals || typeof subtotals !== 'object' || !top) return null;
  const categorySubtotals = {} as Record<Category, number>;
  for (const c of CATEGORIES) {
    const v = Number(subtotals[c] ?? 0);
    if (!Number.isFinite(v)) return null;
    categorySubtotals[c] = v;
  }
  return {
    reportingPeriod: row.reporting_period as ReportingPeriod,
    snapshotDate: row.snapshot_date,
    totalKgCo2e: total,
    categorySubtotals,
    topContributors: {
      categories: Array.isArray(top.categories) ? (top.categories as SnapshotContributor[]) : [],
      entries: Array.isArray(top.entries) ? (top.entries as SnapshotContributor[]) : [],
    },
    entryCount: row.entry_count,
    excludedEntryCount: row.excluded_entry_count,
    factorTableVersion: row.factor_table_version,
    capturedAt: row.updated_at,
  };
}
