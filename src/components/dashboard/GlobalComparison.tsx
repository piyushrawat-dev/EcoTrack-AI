import { GLOBAL_AVERAGE_REFERENCE } from '../../domain';
import { ArrowUpRightIcon } from '../icons';
import './globalComparison.css';

/** Within this share of the average, the footprint counts as "about the same". */
const SAME_BAND = 0.02;

export interface GlobalComparisonProps {
  /** Your footprint in kg CO2e: per year for 'year', per day for 'day'. */
  kgCo2e: number;
  /** 'year' compares with the yearly per-person average; 'day' with its daily equivalent (4.7 t / 365). */
  basis: 'year' | 'day';
}

/** "Our World in Data, per-capita CO2 emissions (https://...)" gives "Our World in Data, 2022" and the URL. */
function sourceLink(source: string, year: number): { label: string; url: string | null } {
  const match = /^(.*?)\s*\((https?:\/\/[^\s)]+)\)\s*$/.exec(source);
  const name = (match?.[1] ?? source).split(',')[0]?.trim() || source;
  return { label: `${name}, ${year}`, url: match?.[2] ?? null };
}

const fmt1 = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

function sentenceFor(kg: number, average: number, basis: 'year' | 'day'): string {
  const diff = average > 0 ? (kg - average) / average : 0;
  const same = Math.abs(diff) <= SAME_BAND;
  if (basis === 'year') {
    const reference = `the global average of ${fmt1(GLOBAL_AVERAGE_REFERENCE.tonnesCo2ePerYear)} t per person a year.`;
    if (same) return `About the same as ${reference}`;
    return `${Math.round(Math.abs(diff) * 100).toLocaleString('en-US')}% ${diff > 0 ? 'above' : 'below'} ${reference}`;
  }
  if (same) return `About the same as the global daily average of ${fmt1(average)} kg per person.`;
  return `${diff > 0 ? 'Above' : 'Below'} the global daily average of about ${fmt1(average)} kg per person.`;
}

/**
 * Compares a footprint with the global per-person average (Req 3.6): a thin gauge scaled to
 * 1.25 times the larger value, with a "You" marker and an "Average" tick (decorative), the same
 * comparison in words, and the source as a standalone link.
 */
export function GlobalComparison({ kgCo2e, basis }: GlobalComparisonProps) {
  const ref = GLOBAL_AVERAGE_REFERENCE;
  const average = basis === 'year' ? ref.tonnesCo2ePerYear * 1000 : (ref.tonnesCo2ePerYear * 1000) / 365;
  const you = Math.max(0, kgCo2e);
  const scaleMax = Math.max(you, average) * 1.25;
  const youShare = scaleMax > 0 ? you / scaleMax : 0;
  const averageShare = scaleMax > 0 ? average / scaleMax : 0;
  const link = sourceLink(ref.source, ref.year);
  // Labels near the left end align to their marker instead of centring on it, so they stay in the card.
  const align = (share: number) => (share < 0.12 ? 'start' : 'center');

  return (
    <div className="gc">
      <div
        className="gc-gauge"
        aria-hidden="true"
        style={{ ['--gc-you' as string]: youShare, ['--gc-avg' as string]: averageShare }}
      >
        <span className="gc-label gc-label--you" data-align={align(youShare)}>
          You
        </span>
        <span className="gc-track">
          <span className="gc-fill" />
        </span>
        <span className="gc-marker" />
        <span className="gc-tick" />
        <span className="gc-label gc-label--avg" data-align={align(averageShare)}>
          Average
        </span>
      </div>
      <p className="gc-text">{sentenceFor(you, average, basis)}</p>
      {link.url ? (
        <a className="gc-source" href={link.url} target="_blank" rel="noopener noreferrer">
          {link.label}
          <ArrowUpRightIcon size={16} weight="regular" aria-hidden="true" focusable="false" />
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      ) : (
        <p className="gc-source-text">Source: {link.label}</p>
      )}
    </div>
  );
}
