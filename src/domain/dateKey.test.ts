import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { addDays, compareDateKeys, isDateKey, localDateKey, todayKey } from './dateKey';

const DAY_MS = 24 * 60 * 60 * 1000;
const pad = (n: number, width = 2) => String(n).padStart(width, '0');
const keyOf = (year: number, month: number, day: number) => `${pad(year, 4)}-${pad(month)}-${pad(day)}`;

/** Real calendar dates from 1970 to 2100, as date keys. */
const dateKeyArb = fc
  .date({ min: new Date(Date.UTC(1970, 0, 1)), max: new Date(Date.UTC(2100, 11, 31)) })
  .map((d) => d.toISOString().slice(0, 10));

describe('isDateKey', () => {
  it('accepts real calendar dates, including leap days', () => {
    for (const key of ['2025-01-01', '2025-02-28', '2024-02-29', '2000-02-29', '1999-12-31', '2025-04-30', '0001-01-01']) {
      expect(isDateKey(key)).toBe(true);
    }
  });

  it('rejects impossible dates such as 2025-02-30', () => {
    for (const key of ['2025-02-30', '2025-02-29', '1900-02-29', '2025-04-31', '2025-13-01', '2025-00-10', '2025-01-00', '2025-01-32']) {
      expect(isDateKey(key)).toBe(false);
    }
  });

  it('rejects other shapes and non-strings', () => {
    for (const value of ['2025-1-01', '25-01-01', '20250101', '2025-01-01T00:00:00Z', ' 2025-01-01', '2025-01-01 ', '', 'abcd-ef-gh']) {
      expect(isDateKey(value)).toBe(false);
    }
    for (const value of [20250101, null, undefined, new Date(Date.UTC(2025, 0, 1)), {}]) {
      expect(isDateKey(value)).toBe(false);
    }
  });

  it('accepts the date part of any UTC timestamp', () => {
    fc.assert(fc.property(dateKeyArb, (key) => isDateKey(key)));
  });
});

describe('localDateKey and todayKey', () => {
  it('uses the local calendar day, not the UTC one', () => {
    expect(localDateKey(new Date(2025, 0, 31, 23, 59))).toBe('2025-01-31');
    expect(localDateKey(new Date(2025, 1, 1, 0, 1))).toBe('2025-02-01');
    expect(localDateKey(new Date(2025, 0, 31, 23, 59).toISOString())).toBe('2025-01-31');
    expect(localDateKey(new Date(2025, 11, 31, 12, 0).toISOString())).toBe('2025-12-31');
  });

  it('round-trips any local date and time of day', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1971, max: 2099 }),
        fc.integer({ min: 1, max: 12 }),
        fc.integer({ min: 1, max: 28 }),
        fc.integer({ min: 0, max: 23 }),
        fc.integer({ min: 0, max: 59 }),
        (year, month, day, hour, minute) => {
          const at = new Date(year, month - 1, day, hour, minute);
          expect(localDateKey(at)).toBe(keyOf(year, month, day));
          expect(localDateKey(at.toISOString())).toBe(keyOf(year, month, day));
        },
      ),
    );
  });

  it('throws on an invalid timestamp', () => {
    expect(() => localDateKey('not a date')).toThrow(RangeError);
  });

  it('todayKey is the local date of now', () => {
    const now = new Date(2025, 5, 15, 8, 30);
    expect(todayKey(now)).toBe('2025-06-15');
    expect(todayKey()).toBe(localDateKey(new Date()));
  });
});

describe('addDays', () => {
  it('rolls over months and years in both directions', () => {
    expect(addDays('2025-01-31', 1)).toBe('2025-02-01');
    expect(addDays('2025-02-28', 1)).toBe('2025-03-01');
    expect(addDays('2024-02-28', 1)).toBe('2024-02-29');
    expect(addDays('2025-12-31', 1)).toBe('2026-01-01');
    expect(addDays('2026-01-01', -1)).toBe('2025-12-31');
    expect(addDays('2025-03-01', -1)).toBe('2025-02-28');
    expect(addDays('2024-03-01', -1)).toBe('2024-02-29');
    expect(addDays('2025-01-01', 365)).toBe('2026-01-01');
    expect(addDays('2024-01-01', 366)).toBe('2025-01-01');
    expect(addDays('2025-06-15', 0)).toBe('2025-06-15');
    expect(addDays('2025-03-02', -6)).toBe('2025-02-24');
  });

  it('rejects an invalid key or a fractional day count', () => {
    expect(() => addDays('2025-02-30', 1)).toThrow(RangeError);
    expect(() => addDays('2025-01-01', 1.5)).toThrow(RangeError);
  });

  it('moves exactly n whole days, stays valid and reverses with -n', () => {
    fc.assert(
      fc.property(dateKeyArb, fc.integer({ min: -2000, max: 2000 }), (key, n) => {
        const moved = addDays(key, n);
        expect(isDateKey(moved)).toBe(true);
        expect(Date.parse(moved) - Date.parse(key)).toBe(n * DAY_MS);
        expect(addDays(moved, -n)).toBe(key);
        expect(Math.sign(compareDateKeys(moved, key))).toBe(Math.sign(n));
      }),
    );
  });
});

describe('compareDateKeys', () => {
  it('sorts date keys chronologically', () => {
    expect(['2025-01-10', '2024-12-31', '2025-01-02', '2025-01-02'].sort(compareDateKeys)).toEqual([
      '2024-12-31',
      '2025-01-02',
      '2025-01-02',
      '2025-01-10',
    ]);
  });

  it('agrees with the order of the dates', () => {
    fc.assert(
      fc.property(dateKeyArb, dateKeyArb, (a, b) => {
        expect(Math.sign(compareDateKeys(a, b))).toBe(Math.sign(Date.parse(a) - Date.parse(b)));
      }),
    );
  });
});
