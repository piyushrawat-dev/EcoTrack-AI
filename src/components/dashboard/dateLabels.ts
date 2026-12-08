import { addDays } from '../../domain';

/** Local midnight of a `YYYY-MM-DD` date key. */
export function dateFromKey(key: string): Date {
  return new Date(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1, Number(key.slice(8, 10)));
}

const sameYear = (key: string, today: string) => key.slice(0, 4) === today.slice(0, 4);

/** "Wednesday, 3 December" in the user's locale (the Today card). */
export function longDate(key: string): string {
  return new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'long' }).format(dateFromKey(key));
}

/** "28 November", with the year when it is not this year ("since ..."). */
export function dayMonth(key: string, today: string): string {
  return new Intl.DateTimeFormat(undefined, {
    day: 'numeric',
    month: 'long',
    ...(sameYear(key, today) ? {} : { year: 'numeric' }),
  }).format(dateFromKey(key));
}

/** "Yesterday", or "Mon 1 Dec" with the year when it is not this year (Earlier days). */
export function dayLabel(key: string, today: string): string {
  if (key === addDays(today, -1)) return 'Yesterday';
  return new Intl.DateTimeFormat(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    ...(sameYear(key, today) ? {} : { year: 'numeric' }),
  }).format(dateFromKey(key));
}
