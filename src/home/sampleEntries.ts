import {
  EMISSION_FACTOR_TABLE,
  calculateFootprint,
  type ActivityEntry,
  type Footprint,
  type ReportingPeriod,
} from '../domain';

const STAMP = '2025-01-01T00:00:00.000Z';

export interface DemoInputs {
  /** kWh of grid electricity per week. */
  electricityKwh: number;
  /** Kilometres driven in a petrol car per week. */
  carKm: number;
  /** Kilograms of beef per week. */
  beefKg: number;
  /** Kilograms of landfill waste per week. */
  landfillKg: number;
}

/** Builds weekly Activity_Entry records; zero quantities are left out, as the entry schema requires quantity > 0. */
export function buildDemoEntries(inputs: DemoInputs): ActivityEntry[] {
  const base = { reportingPeriod: 'week' as const, createdAt: STAMP, updatedAt: STAMP };
  const entries: ActivityEntry[] = [];
  if (inputs.electricityKwh > 0) {
    entries.push({
      ...base,
      id: 'demo-electricity',
      category: 'electricity',
      quantity: inputs.electricityKwh,
      unit: 'kWh',
      details: { sourceType: 'grid' },
    });
  }
  if (inputs.carKm > 0) {
    entries.push({
      ...base,
      id: 'demo-transportation',
      category: 'transportation',
      quantity: inputs.carKm,
      unit: 'km',
      details: { mode: 'car_petrol', distanceKm: inputs.carKm, tripCount: 1 },
    });
  }
  if (inputs.beefKg > 0) {
    entries.push({
      ...base,
      id: 'demo-products',
      category: 'products',
      quantity: inputs.beefKg,
      unit: 'kg',
      details: { productType: 'beef' },
    });
  }
  if (inputs.landfillKg > 0) {
    entries.push({
      ...base,
      id: 'demo-waste',
      category: 'waste',
      quantity: inputs.landfillKg,
      unit: 'kg',
      details: { wasteType: 'landfill' },
    });
  }
  return entries;
}

/** Runs the app's own calculator over the demo entries. */
export function calculateDemo(inputs: DemoInputs, period: ReportingPeriod): { entries: ActivityEntry[]; footprint: Footprint } {
  const entries = buildDemoEntries(inputs);
  return { entries, footprint: calculateFootprint(entries, EMISSION_FACTOR_TABLE, period) };
}

/** The example week shown in the hero. */
export const HERO_INPUTS: DemoInputs = { electricityKwh: 40, carKm: 60, beefKg: 0.5, landfillKg: 3 };

export function factorFor(matchKey: string) {
  const f = EMISSION_FACTOR_TABLE.factors.find((x) => x.matchKey === matchKey);
  if (!f) throw new Error(`Missing emission factor: ${matchKey}`);
  return f;
}
