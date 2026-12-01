import {
  ELECTRICITY_SOURCES,
  PRODUCT_TYPES,
  TRANSPORT_MODES,
  WASTE_TYPES,
  type Category,
} from './types';

export interface EmissionFactor {
  id: string;
  category: Category;
  /** e.g. "transportation.car_petrol", "electricity.grid" */
  matchKey: string;
  /** kg CO2e per unit */
  value: number;
  unit: string;
  /** Citation shown in the Dashboard factor-table notice. */
  source: string;
}

export interface EmissionFactorTable {
  version: string;
  factors: EmissionFactor[];
}

export interface GlobalAverageReference {
  tonnesCo2ePerYear: number;
  source: string;
  year: number;
}

const SRC_IEA = 'IEA Electricity CO2 intensity data (https://www.iea.org/data-and-statistics)';
const SRC_EPA_HUB = 'US EPA GHG Emission Factors Hub (https://www.epa.gov/climateleadership/ghg-emission-factors-hub)';
const SRC_DEFRA = 'UK DEFRA/BEIS GHG conversion factors for company reporting';
const SRC_OWID = 'Our World in Data, Environmental impacts of food (https://ourworldindata.org/environmental-impacts-of-food)';
const SRC_WARM = 'US EPA WARM model (https://www.epa.gov/warm)';

type Row = [value: number, unit: string, source: string];

const ROWS: Record<Category, Record<string, Row>> = {
  electricity: {
    grid: [0.45, 'kWh', SRC_IEA],
    solar: [0, 'kWh', `${SRC_IEA}; zero direct operational emissions`],
    natural_gas: [0.2, 'kWh', SRC_EPA_HUB],
  },
  transportation: {
    car_petrol: [0.17, 'km', `${SRC_DEFRA}; ${SRC_EPA_HUB}`],
    car_diesel: [0.16, 'km', `${SRC_DEFRA}; ${SRC_EPA_HUB}`],
    car_electric: [0.05, 'km', `${SRC_DEFRA}; ${SRC_EPA_HUB}`],
    motorcycle: [0.11, 'km', SRC_DEFRA],
    bus: [0.1, 'km', SRC_DEFRA],
    train: [0.04, 'km', SRC_DEFRA],
    metro: [0.03, 'km', SRC_DEFRA],
    bicycle: [0, 'km', 'Zero direct operational emissions'],
    walking: [0, 'km', 'Zero direct operational emissions'],
    flight: [0.25, 'km', SRC_DEFRA],
  },
  products: {
    beef: [60, 'kg', SRC_OWID],
    poultry: [6, 'kg', SRC_OWID],
    vegetables: [2, 'kg', SRC_OWID],
    dairy: [3.2, 'kg', SRC_OWID],
    clothing: [22, 'kg', 'Lifecycle assessment literature (textile footprint estimates)'],
    electronics: [70, 'unit', 'Lifecycle assessment literature (consumer electronics footprint estimates)'],
  },
  waste: {
    landfill: [0.5, 'kg', SRC_WARM],
    recycled: [0.02, 'kg', SRC_WARM],
    composted: [0.05, 'kg', SRC_WARM],
  },
};

function buildFactors(): EmissionFactor[] {
  const keys: Record<Category, readonly string[]> = {
    electricity: ELECTRICITY_SOURCES,
    transportation: TRANSPORT_MODES,
    products: PRODUCT_TYPES,
    waste: WASTE_TYPES,
  };
  const factors: EmissionFactor[] = [];
  for (const category of Object.keys(keys) as Category[]) {
    for (const key of keys[category]) {
      const row = ROWS[category][key];
      if (!row) throw new Error(`Missing emission factor row: ${category}.${key}`);
      const [value, unit, source] = row;
      const matchKey = `${category}.${key}`;
      factors.push({ id: matchKey, category, matchKey, value, unit, source });
    }
  }
  return factors;
}

export const EMISSION_FACTOR_TABLE: EmissionFactorTable = {
  version: '2025.1',
  factors: buildFactors(),
};

export const GLOBAL_AVERAGE_REFERENCE: GlobalAverageReference = {
  tonnesCo2ePerYear: 4.7,
  source: "Our World in Data, per-capita CO2 emissions (https://ourworldindata.org/co2-emissions)",
  year: 2022,
};
