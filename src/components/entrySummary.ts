import type { ActivityEntry, ReportingPeriod } from '../domain';
import { MODE_OPTIONS, PRODUCT_OPTIONS, SOURCE_OPTIONS, WASTE_OPTIONS, type Option } from './entryFormModel';

/** A readable name and a one-line description of an activity entry. */
export interface EntrySummary {
  /** What the activity is, for example "Car (petrol)" or "Grid electricity". */
  title: string;
  /** How much and how often, for example "18 km × 22 trips per month". */
  detail: string;
}

const PER_PERIOD: Record<ReportingPeriod, string> = {
  day: 'per day',
  week: 'per week',
  month: 'per month',
  year: 'per year',
};

const labelOf = (options: readonly Option[], value: string): string =>
  options.find((o) => o.value === value)?.label ?? value;

/** A quantity for display: at most 2 decimals, with thousands separators ("1,400", "1.5"). */
export function formatQuantity(n: number): string {
  return n.toLocaleString('en-US', { maximumFractionDigits: 2 });
}

const counted = (n: number, one: string, many: string): string => `${formatQuantity(n)} ${n === 1 ? one : many}`;

/** Entries ordered by last change, newest first (ties keep their order). */
export function newestFirst(entries: readonly ActivityEntry[]): ActivityEntry[] {
  const time = (e: ActivityEntry) => Date.parse(e.updatedAt) || 0;
  return [...entries].sort((a, b) => time(b) - time(a));
}

/**
 * The name and detail line shown for an entry in lists, top sources and editors. Labels come from the
 * Entry_Form options, so a list always uses the same words as the form that created the entry.
 */
export function describeEntry(entry: ActivityEntry): EntrySummary {
  const per = PER_PERIOD[entry.reportingPeriod];
  switch (entry.category) {
    case 'electricity':
      return {
        title: `${labelOf(SOURCE_OPTIONS, entry.details.sourceType)} electricity`,
        detail: `${formatQuantity(entry.quantity)} kWh ${per}`,
      };
    case 'transportation':
      return {
        title: labelOf(MODE_OPTIONS, entry.details.mode),
        detail: `${formatQuantity(entry.details.distanceKm)} km × ${counted(entry.details.tripCount, 'trip', 'trips')} ${per}`,
      };
    case 'products': {
      const title = labelOf(PRODUCT_OPTIONS, entry.details.productType);
      return entry.unit === 'unit'
        ? { title, detail: `${counted(entry.quantity, 'item', 'items')} ${per}` }
        : { title, detail: `${formatQuantity(entry.quantity)} ${entry.unit} ${per}` };
    }
    case 'waste':
      return {
        title: `${labelOf(WASTE_OPTIONS, entry.details.wasteType)} waste`,
        detail: `${formatQuantity(entry.quantity)} kg ${per}`,
      };
  }
}
