import {
  ELECTRICITY_SOURCES,
  PRODUCT_TYPES,
  REPORTING_PERIODS,
  TRANSPORT_MODES,
  WASTE_TYPES,
  validateActivityEntry,
  type ActivityEntry,
  type Category,
  type EntryFormValidationError,
} from '../domain';

/** Raw text state of the form. Everything is a string so invalid input can reach validation. */
export interface EntryFormState {
  category: Category;
  reportingPeriod: string;
  quantity: string;
  unit: string;
  sourceType: string;
  mode: string;
  distanceKm: string;
  tripCount: string;
  productType: string;
  wasteType: string;
}

export interface Option {
  value: string;
  label: string;
}

export const PERIOD_OPTIONS: Option[] = REPORTING_PERIODS.map((p) => ({
  value: p,
  label: { day: 'Per day', week: 'Per week', month: 'Per month', year: 'Per year' }[p],
}));

const ELECTRICITY_LABELS: Record<(typeof ELECTRICITY_SOURCES)[number], string> = {
  grid: 'Grid',
  solar: 'Solar',
  natural_gas: 'Natural gas',
};
export const SOURCE_OPTIONS: Option[] = ELECTRICITY_SOURCES.map((v) => ({
  value: v,
  label: ELECTRICITY_LABELS[v],
}));

const MODE_LABELS: Record<(typeof TRANSPORT_MODES)[number], string> = {
  car_petrol: 'Car (petrol)',
  car_diesel: 'Car (diesel)',
  car_electric: 'Car (electric)',
  motorcycle: 'Motorcycle',
  bus: 'Bus',
  train: 'Train',
  metro: 'Metro',
  bicycle: 'Bicycle',
  walking: 'Walking',
  flight: 'Flight',
};
export const MODE_OPTIONS: Option[] = TRANSPORT_MODES.map((v) => ({
  value: v,
  label: MODE_LABELS[v],
}));

const PRODUCT_LABELS: Record<(typeof PRODUCT_TYPES)[number], string> = {
  beef: 'Beef',
  poultry: 'Poultry',
  vegetables: 'Vegetables',
  dairy: 'Dairy',
  clothing: 'Clothing',
  electronics: 'Electronics',
};
export const PRODUCT_OPTIONS: Option[] = PRODUCT_TYPES.map((v) => ({
  value: v,
  label: PRODUCT_LABELS[v],
}));

const WASTE_LABELS: Record<(typeof WASTE_TYPES)[number], string> = {
  landfill: 'Landfill',
  recycled: 'Recycled',
  composted: 'Composted',
};
export const WASTE_OPTIONS: Option[] = WASTE_TYPES.map((v) => ({
  value: v,
  label: WASTE_LABELS[v],
}));

/**
 * Units the emission factors are defined for. Offering only the matching unit keeps the
 * calculation correct (quantity is multiplied by a per-unit factor).
 */
export function productUnitOptions(productType: string): Option[] {
  return productType === 'electronics'
    ? [{ value: 'unit', label: 'items (unit)' }]
    : [{ value: 'kg', label: 'Kilograms (kg)' }];
}

export function defaultProductUnit(productType: string): string {
  return productType === 'electronics' ? 'unit' : 'kg';
}

/** Fixed unit for Categories where the unit is implied by the field (Req 1.2, 1.3, 1.5). */
export function fixedUnit(category: Category): string | undefined {
  switch (category) {
    case 'electricity':
      return 'kWh';
    case 'transportation':
      return 'km';
    case 'waste':
      return 'kg';
    case 'products':
      return undefined;
  }
}

export function emptyFormState(category: Category = 'electricity'): EntryFormState {
  return {
    category,
    reportingPeriod: '',
    quantity: '',
    unit: fixedUnit(category) ?? '',
    sourceType: '',
    mode: '',
    distanceKm: '',
    tripCount: '1',
    productType: '',
    wasteType: '',
  };
}

export function stateFromEntry(entry: ActivityEntry): EntryFormState {
  const base = { ...emptyFormState(entry.category), reportingPeriod: entry.reportingPeriod };
  switch (entry.category) {
    case 'electricity':
      return { ...base, quantity: String(entry.quantity), sourceType: entry.details.sourceType };
    case 'transportation':
      return {
        ...base,
        mode: entry.details.mode,
        distanceKm: String(entry.details.distanceKm),
        tripCount: String(entry.details.tripCount),
      };
    case 'products':
      return {
        ...base,
        quantity: String(entry.quantity),
        unit: entry.unit,
        productType: entry.details.productType,
      };
    case 'waste':
      return { ...base, quantity: String(entry.quantity), wasteType: entry.details.wasteType };
  }
}

/** Empty text is "missing" (undefined); other text becomes a number, or NaN when not numeric. */
export function parseNumber(text: string): number | undefined {
  const trimmed = text.trim();
  if (trimmed === '') return undefined;
  return Number(trimmed);
}

function orUndefined(text: string): string | undefined {
  return text === '' ? undefined : text;
}

/**
 * Builds the unvalidated candidate that `validateActivityEntry` checks. `meta.usageDate` (`YYYY-MM-DD`)
 * is copied when given and left out of the entry when undefined.
 */
export function buildCandidate(
  state: EntryFormState,
  meta: { id: string; createdAt: string; updatedAt: string; usageDate?: string },
): Record<string, unknown> {
  const { usageDate, ...ids } = meta;
  const common = {
    ...ids,
    ...(usageDate !== undefined ? { usageDate } : {}),
    category: state.category,
    reportingPeriod: orUndefined(state.reportingPeriod),
    unit: orUndefined(fixedUnit(state.category) ?? state.unit),
  };
  switch (state.category) {
    case 'electricity':
      return {
        ...common,
        quantity: parseNumber(state.quantity),
        details: { sourceType: orUndefined(state.sourceType) },
      };
    case 'transportation': {
      const distanceKm = parseNumber(state.distanceKm);
      const tripCount = parseNumber(state.tripCount);
      // Emissions factors are per km, so the entry quantity is total distance over all trips.
      const quantity =
        distanceKm !== undefined && tripCount !== undefined ? distanceKm * tripCount : undefined;
      return {
        ...common,
        quantity,
        details: { mode: orUndefined(state.mode), distanceKm, tripCount },
      };
    }
    case 'products':
      return {
        ...common,
        quantity: parseNumber(state.quantity),
        details: { productType: orUndefined(state.productType) },
      };
    case 'waste':
      return {
        ...common,
        quantity: parseNumber(state.quantity),
        details: { wasteType: orUndefined(state.wasteType) },
      };
  }
}

/** Fields that have an input on screen for a Category, in on-screen order. */
export function visibleFields(category: Category): string[] {
  switch (category) {
    case 'electricity':
      return ['quantity', 'details.sourceType', 'reportingPeriod'];
    case 'transportation':
      return ['details.mode', 'details.distanceKm', 'details.tripCount', 'reportingPeriod'];
    case 'products':
      return ['details.productType', 'quantity', 'unit', 'reportingPeriod'];
    case 'waste':
      return ['details.wasteType', 'quantity', 'reportingPeriod'];
  }
}

export type FormValidation =
  | { ok: true; entry: ActivityEntry }
  | { ok: false; errors: EntryFormValidationError[] };

/**
 * Validates the form with the shared domain validator (Req 1.6-1.8). Errors for derived
 * values with no input of their own (e.g. transportation quantity) are dropped, and errors
 * are returned in on-screen order.
 */
export function validateForm(
  state: EntryFormState,
  meta: { id: string; createdAt: string; updatedAt: string; usageDate?: string },
): FormValidation {
  const result = validateActivityEntry(buildCandidate(state, meta));
  if (result.ok) return result;
  const order = visibleFields(state.category);
  const errors = result.errors
    .filter((e) => order.includes(e.field))
    .sort((a, b) => order.indexOf(a.field) - order.indexOf(b.field));
  // Never report "invalid" with nothing to show: fall back to the unfiltered errors.
  return { ok: false, errors: errors.length > 0 ? errors : result.errors };
}
