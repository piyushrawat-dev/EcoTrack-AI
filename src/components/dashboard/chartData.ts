import {
  CATEGORIES,
  EMISSION_FACTOR_TABLE,
  REPORTING_PERIODS,
  calculateFootprint,
  rankContributors,
  type ActivityEntry,
  type Category,
  type EmissionFactorTable,
  type Footprint,
  type ReportingPeriod,
} from '../../domain';
import { CATEGORY_META } from '../categoryMeta';

/**
 * Pure data for the Dashboard charts. The SVG charts and their text alternatives
 * (Req 6.5) are both rendered from these structures, so they always list the same values.
 */

export interface CategoryBreakdownPoint {
  category: Category;
  label: string;
  kgCo2e: number;
  /** Share of the total, in percent with one decimal; the shares sum to 100 (Req 4.4). */
  percent: number;
}

export interface TrendPoint {
  period: ReportingPeriod;
  label: string;
  /** Total footprint if every entry is normalized to this period, rounded to 1 decimal. */
  kgCo2e: number;
  /** This interval's total as a share of the year total, in percent with one decimal. */
  percentOfYear: number;
  categories: Record<Category, number>;
}

export interface TableData {
  caption: string;
  headers: string[];
  rows: string[][];
}

const PERIOD_LABEL: Record<ReportingPeriod, string> = {
  day: 'Day',
  week: 'Week',
  month: 'Month',
  year: 'Year',
};

export function periodLabel(period: ReportingPeriod): string {
  return PERIOD_LABEL[period];
}

/** Formats a kg CO2e value to one decimal place (Req 2.7). */
export function formatKg(value: number): string {
  return value.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

export function formatPercent(value: number): string {
  return `${value.toFixed(1)}%`;
}

/**
 * One point per Category, largest first (alphabetical on ties). When the total is 0 all four
 * Categories are returned with 0 values in the default order.
 */
export function buildCategoryBreakdown(footprint: Footprint): CategoryBreakdownPoint[] {
  const ranked = rankContributors(footprint, []).categories;
  if (ranked.length === 0) {
    return CATEGORIES.map((category) => ({
      category,
      label: CATEGORY_META[category].label,
      kgCo2e: 0,
      percent: 0,
    }));
  }
  return ranked.map((c) => ({
    category: c.id as Category,
    label: c.label,
    kgCo2e: c.kgCo2e,
    percent: c.percentOfTotal,
  }));
}

/**
 * One point per Reporting_Period interval (day, week, month, year). Each point is the footprint
 * obtained by normalizing every entry to that interval, with the per-Category split.
 */
export function buildTrendData(
  entries: ActivityEntry[],
  factorTable: EmissionFactorTable = EMISSION_FACTOR_TABLE,
): TrendPoint[] {
  const footprints = REPORTING_PERIODS.map((period) => calculateFootprint(entries, factorTable, period));
  const yearTotal = footprints[REPORTING_PERIODS.indexOf('year')]?.totalKgCo2e ?? 0;
  return REPORTING_PERIODS.map((period, i) => {
    const fp = footprints[i] as Footprint;
    return {
      period,
      label: PERIOD_LABEL[period],
      kgCo2e: fp.totalKgCo2e,
      percentOfYear: yearTotal > 0 ? Math.round((fp.totalKgCo2e / yearTotal) * 1000) / 10 : 0,
      categories: { ...fp.categorySubtotals },
    };
  });
}

export function categoryBreakdownTable(points: CategoryBreakdownPoint[]): TableData {
  return {
    caption: 'Footprint by Category',
    headers: ['Category', 'kg CO2e', 'Share of total'],
    rows: points.map((p) => [p.label, formatKg(p.kgCo2e), formatPercent(p.percent)]),
  };
}

export function trendTable(points: TrendPoint[]): TableData {
  return {
    caption: 'Footprint by Reporting_Period interval',
    headers: [
      'Interval',
      'Total kg CO2e',
      'Share of year',
      ...CATEGORIES.map((c) => `${CATEGORY_META[c].label} kg CO2e`),
    ],
    rows: points.map((p) => [
      p.label,
      formatKg(p.kgCo2e),
      formatPercent(p.percentOfYear),
      ...CATEGORIES.map((c) => formatKg(p.categories[c])),
    ]),
  };
}
