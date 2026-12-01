import type { EmissionFactorTable } from './emissionFactors';
import type { Footprint } from './emissionCalculator';
import { CATEGORIES, type ActivityEntry, type Category } from './types';

export interface Recommendation {
  id: string;
  title: string;
  explanation: string;
  category: Category;
  /** kg CO2e per Footprint reporting period; full precision, never above the targeted entries' emissions. */
  estimatedSavingKgCo2e: number;
  targetEntryIds: string[];
  dismissed: boolean;
}

export interface AdoptionProjection {
  projectedKgCo2e: number;
  savingKgCo2e: number;
  /** Percentage of the original total, 0 to 100. */
  reductionPercent: number;
}

export const MIN_RECOMMENDATIONS = 3;
export const MAX_RECOMMENDATIONS = 8;

interface Candidate extends Recommendation {
  generic: boolean;
}

interface Target {
  entry: ActivityEntry;
  kg: number;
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

const fmt = (n: number): string => (Math.round(n * 10) / 10).toFixed(1);

/**
 * Generates 3 to 8 rule-based Recommendations (when any entry emits > 0 kg CO2e),
 * ordered by estimated saving descending. Pure and deterministic.
 */
export function generateRecommendations(
  footprint: Footprint,
  entries: ActivityEntry[],
  factorTable: EmissionFactorTable,
  dismissedIds: string[],
): Recommendation[] {
  const dismissed = new Set(dismissedIds);
  const factors = new Map(factorTable.factors.map((f) => [f.matchKey, f.value]));
  const emissionById = new Map<string, number>();
  for (const r of footprint.entryResults) {
    if (!r.excluded && r.kgCo2ePrecise > 0) emissionById.set(r.entryId, r.kgCo2ePrecise);
  }

  // Emitting entries with their matched factor key.
  const emitting: Array<Target & { key: string }> = [];
  const categoryKg: Record<Category, number> = { electricity: 0, transportation: 0, products: 0, waste: 0 };
  for (const entry of entries) {
    const kg = emissionById.get(entry.id);
    if (kg === undefined) continue;
    emitting.push({ entry, kg, key: matchKeyFor(entry) });
    categoryKg[entry.category] += kg;
  }
  if (emitting.length === 0) return [];

  const candidates: Candidate[] = [];

  /** Rule: shift `share` of matching entries' activity from one factor key to another. */
  const addSwitch = (
    id: string,
    category: Category,
    fromKeys: string[],
    toKey: string,
    share: number,
    title: string,
    why: string,
  ): void => {
    const to = factors.get(toKey);
    if (to === undefined) return;
    const targets = emitting.filter((t) => fromKeys.includes(t.key));
    if (targets.length === 0) return;
    let saving = 0;
    let total = 0;
    for (const t of targets) {
      const from = factors.get(t.key);
      if (!from || from <= 0) continue;
      saving += t.kg * share * Math.max(0, 1 - to / from);
      total += t.kg;
    }
    push(id, category, targets, saving, total, title, why);
  };

  /** Rule: reduce matching entries' activity by `share`. */
  const addReduce = (
    id: string,
    category: Category,
    keys: string[] | null,
    share: number,
    title: string,
    why: string,
  ): void => {
    const targets = emitting.filter((t) => t.entry.category === category && (!keys || keys.includes(t.key)));
    if (targets.length === 0) return;
    const total = targets.reduce((s, t) => s + t.kg, 0);
    push(id, category, targets, total * share, total, title, why);
  };

  const push = (
    id: string,
    category: Category,
    targets: Target[],
    rawSaving: number,
    targetTotal: number,
    title: string,
    why: string,
    generic = false,
  ): void => {
    const saving = Math.min(rawSaving, targetTotal);
    if (!(saving > 0)) return;
    candidates.push({
      id,
      title,
      explanation: `${why} Based on your entries, this could save about ${fmt(saving)} kg CO2e per ${footprint.reportingPeriod}.`,
      category,
      estimatedSavingKgCo2e: saving,
      targetEntryIds: targets.map((t) => t.entry.id),
      dismissed: false,
      generic,
    });
  };

  // Electricity
  addSwitch('rec.electricity.switch-to-solar', 'electricity', ['electricity.grid', 'electricity.natural_gas'], 'electricity.solar', 0.5,
    'Cover half your electricity with solar', 'Rooftop or community solar has near-zero operating emissions.');
  addReduce('rec.electricity.efficiency', 'electricity', ['electricity.grid', 'electricity.natural_gas'], 0.15,
    'Cut electricity use by 15%', 'LED lighting, efficient appliances and switching off standby devices lower consumption.');

  // Transportation
  addSwitch('rec.transportation.car-to-train', 'transportation', ['transportation.car_petrol', 'transportation.car_diesel'], 'transportation.train', 0.5,
    'Take the train for half your car trips', 'Rail emits far less CO2e per kilometre than a petrol or diesel car.');
  addSwitch('rec.transportation.motorcycle-to-metro', 'transportation', ['transportation.motorcycle'], 'transportation.metro', 0.5,
    'Use the metro for half your motorcycle trips', 'Metro travel has a much lower emission factor per kilometre.');
  addSwitch('rec.transportation.petrol-to-electric', 'transportation', ['transportation.car_petrol', 'transportation.car_diesel'], 'transportation.car_electric', 0.5,
    'Switch half your car distance to an electric car', 'Electric cars have a lower emission factor per kilometre.');
  addSwitch('rec.transportation.flight-to-train', 'transportation', ['transportation.flight'], 'transportation.train', 0.5,
    'Replace half your flight distance with train travel', 'Flights are among the most emission-intensive ways to travel.');
  addReduce('rec.transportation.carpool', 'transportation', ['transportation.car_petrol', 'transportation.car_diesel', 'transportation.car_electric', 'transportation.motorcycle'], 0.2,
    'Carpool or combine trips to cut 20% of driving', 'Fewer, fuller trips reduce fuel use per person.');

  // Products
  addSwitch('rec.products.beef-to-poultry', 'products', ['products.beef'], 'products.poultry', 0.5,
    'Swap half your beef for poultry', 'Beef has one of the highest emission factors of any food.');
  addSwitch('rec.products.beef-to-vegetables', 'products', ['products.beef'], 'products.vegetables', 0.25,
    'Replace a quarter of your beef with vegetables', 'Plant-based meals have a fraction of beef\'s footprint.');
  addReduce('rec.products.less-dairy', 'products', ['products.dairy'], 0.25,
    'Reduce dairy by 25%', 'Choosing plant-based alternatives for some dairy lowers food emissions.');
  addReduce('rec.products.buy-less-clothing', 'products', ['products.clothing'], 0.3,
    'Buy 30% less new clothing', 'Second-hand and longer-lasting clothes avoid manufacturing emissions.');
  addReduce('rec.products.extend-electronics', 'products', ['products.electronics'], 0.25,
    'Extend the life of your electronics', 'Repairing and keeping devices longer avoids new-device manufacturing emissions.');

  // Waste
  addSwitch('rec.waste.landfill-to-compost', 'waste', ['waste.landfill'], 'waste.composted', 0.5,
    'Compost half your landfill waste', 'Composting organic waste emits less than landfill disposal.');
  addSwitch('rec.waste.landfill-to-recycle', 'waste', ['waste.landfill'], 'waste.recycled', 0.5,
    'Recycle half your landfill waste', 'Recycling has a much lower emission factor than landfill.');

  // Generic reduction goals, used to guarantee a minimum count.
  for (const category of CATEGORIES) {
    if (categoryKg[category] <= 0) continue;
    const targets = emitting.filter((t) => t.entry.category === category);
    for (const pct of [10, 20, 30]) {
      push(`rec.${category}.cut-${pct}`, category, targets, (categoryKg[category] * pct) / 100, categoryKg[category],
        `Reduce ${category} emissions by ${pct}%`, `Setting a ${pct}% reduction goal for ${category} focuses effort on one of your emission sources.`, true);
    }
  }

  const available = candidates.filter((c) => !dismissed.has(c.id));
  const specific = available.filter((c) => !c.generic);
  const generic = available.filter((c) => c.generic);

  const rank = (a: Candidate, b: Candidate): number =>
    categoryKg[b.category] - categoryKg[a.category] ||
    b.estimatedSavingKgCo2e - a.estimatedSavingKgCo2e ||
    a.id.localeCompare(b.id);

  const chosen = specific.sort(rank).slice(0, MAX_RECOMMENDATIONS);
  if (chosen.length < MIN_RECOMMENDATIONS) {
    for (const g of generic.sort(rank)) {
      if (chosen.length >= MIN_RECOMMENDATIONS) break;
      chosen.push(g);
    }
  }

  return chosen
    .sort((a, b) => b.estimatedSavingKgCo2e - a.estimatedSavingKgCo2e || a.id.localeCompare(b.id))
    .map((candidate) => {
      const rec: Partial<typeof candidate> = { ...candidate };
      delete rec.generic;
      return rec as Recommendation;
    });
}

/**
 * Projected footprint after adopting the given Recommendations.
 * The combined saving is capped at the total so the projection never goes below zero.
 */
export function projectAdoption(footprint: Footprint, adopted: Recommendation[]): AdoptionProjection {
  const total = footprint.totalKgCo2e;
  const rawSaving = adopted.reduce((s, r) => s + r.estimatedSavingKgCo2e, 0);
  const saving = Math.min(Math.max(rawSaving, 0), Math.max(total, 0));
  return {
    projectedKgCo2e: total - saving,
    savingKgCo2e: saving,
    reductionPercent: total > 0 ? (saving / total) * 100 : 0,
  };
}
