import { describe, expect, it } from 'vitest';
import { ELECTRICITY_SOURCES, PRODUCT_TYPES, TRANSPORT_MODES, WASTE_TYPES, type ActivityEntry } from '../domain';
import { describeEntry, formatQuantity } from './entrySummary';

const AT = '2025-06-01T08:30:00.000Z';
const meta = { id: 'e1', createdAt: AT, updatedAt: AT };

const electricity = (sourceType: (typeof ELECTRICITY_SOURCES)[number], quantity = 240): ActivityEntry => ({
  ...meta,
  category: 'electricity',
  reportingPeriod: 'month',
  quantity,
  unit: 'kWh',
  details: { sourceType },
});

const trip = (mode: (typeof TRANSPORT_MODES)[number], distanceKm: number, tripCount: number, reportingPeriod: ActivityEntry['reportingPeriod'] = 'month'): ActivityEntry => ({
  ...meta,
  category: 'transportation',
  reportingPeriod,
  quantity: distanceKm * tripCount,
  unit: 'km',
  details: { mode, distanceKm, tripCount },
});

const product = (productType: (typeof PRODUCT_TYPES)[number], quantity: number, reportingPeriod: ActivityEntry['reportingPeriod'] = 'month'): ActivityEntry => ({
  ...meta,
  category: 'products',
  reportingPeriod,
  quantity,
  unit: productType === 'electronics' ? 'unit' : 'kg',
  details: { productType },
});

const waste = (wasteType: (typeof WASTE_TYPES)[number], quantity = 18): ActivityEntry => ({
  ...meta,
  category: 'waste',
  reportingPeriod: 'month',
  quantity,
  unit: 'kg',
  details: { wasteType },
});

describe('describeEntry', () => {
  it('names and describes each category as in the plan examples', () => {
    expect(describeEntry(electricity('grid'))).toEqual({ title: 'Grid electricity', detail: '240 kWh per month' });
    expect(describeEntry(trip('car_petrol', 18, 22))).toEqual({ title: 'Car (petrol)', detail: '18 km × 22 trips per month' });
    expect(describeEntry(product('beef', 1.5))).toEqual({ title: 'Beef', detail: '1.5 kg per month' });
    expect(describeEntry(product('electronics', 1, 'year'))).toEqual({ title: 'Electronics', detail: '1 item per year' });
    expect(describeEntry(waste('landfill'))).toEqual({ title: 'Landfill waste', detail: '18 kg per month' });
  });

  it('uses singular and plural for trips and items', () => {
    expect(describeEntry(trip('bus', 6, 1, 'day')).detail).toBe('6 km × 1 trip per day');
    expect(describeEntry(trip('bus', 6, 2, 'day')).detail).toBe('6 km × 2 trips per day');
    expect(describeEntry(product('electronics', 2, 'year')).detail).toBe('2 items per year');
  });

  it('formats quantities with thousands separators and at most 2 decimals', () => {
    expect(describeEntry(trip('flight', 1400, 2, 'year')).detail).toBe('1,400 km × 2 trips per year');
    expect(describeEntry(electricity('solar', 1.256)).detail).toBe('1.26 kWh per month');
    expect(formatQuantity(12500)).toBe('12,500');
    expect(formatQuantity(0.5)).toBe('0.5');
  });

  it('gives every known activity a readable title, never a raw id', () => {
    const all: ActivityEntry[] = [
      ...ELECTRICITY_SOURCES.map((s) => electricity(s)),
      ...TRANSPORT_MODES.map((m) => trip(m, 5, 1)),
      ...PRODUCT_TYPES.map((p) => product(p, 1)),
      ...WASTE_TYPES.map((w) => waste(w)),
    ];
    for (const entry of all) {
      const { title, detail } = describeEntry(entry);
      expect(title).not.toMatch(/_/);
      expect(title.charAt(0)).toBe(title.charAt(0).toUpperCase());
      expect(detail).toMatch(/ per (day|week|month|year)$/);
    }
  });
});
