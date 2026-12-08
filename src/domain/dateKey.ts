/**
 * Calendar dates as `YYYY-MM-DD` keys ("date keys"). A key names a day, not an instant: it has no time
 * and no zone. Keys made from timestamps use the user's local calendar day. Day arithmetic runs on UTC
 * dates, so daylight saving changes never skip or repeat a day.
 */

const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const pad2 = (n: number): string => String(n).padStart(2, '0');

function keyFromUtc(date: Date): string {
  return `${String(date.getUTCFullYear()).padStart(4, '0')}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`;
}

/** The UTC midnight of year, month (1 to 12) and day. Out-of-range days and months roll over. */
function utcDate(year: number, month: number, day: number): Date {
  const date = new Date(0);
  // setUTCFullYear, unlike Date.UTC, does not map the years 0 to 99 to 1900 to 1999.
  date.setUTCFullYear(year, month - 1, day);
  return date;
}

function partsOf(key: string): [number, number, number] {
  const [year, month, day] = key.split('-').map(Number);
  return [year ?? NaN, month ?? NaN, day ?? NaN];
}

/** True for a real calendar date written as `YYYY-MM-DD`, so `2025-02-30` and `2025-13-01` are false. */
export function isDateKey(value: unknown): value is string {
  if (typeof value !== 'string' || !DATE_KEY_PATTERN.test(value)) return false;
  const [year, month, day] = partsOf(value);
  return keyFromUtc(utcDate(year, month, day)) === value;
}

/** The local calendar date of `date` (a Date or an ISO timestamp) as a date key. */
export function localDateKey(date: Date | string): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) throw new RangeError(`Invalid date: ${String(date)}`);
  return `${String(d.getFullYear()).padStart(4, '0')}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/** Today's local date key. */
export function todayKey(now: Date = new Date()): string {
  return localDateKey(now);
}

/** The date key `days` calendar days after `key` (a negative count goes back). Throws on an invalid key. */
export function addDays(key: string, days: number): string {
  if (!isDateKey(key)) throw new RangeError(`Invalid date key: ${key}`);
  if (!Number.isInteger(days)) throw new RangeError(`Day count must be a whole number: ${days}`);
  const [year, month, day] = partsOf(key);
  return keyFromUtc(utcDate(year, month, day + days));
}

/** Chronological order for date keys (negative when `a` is earlier). Usable with Array.prototype.sort. */
export function compareDateKeys(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
