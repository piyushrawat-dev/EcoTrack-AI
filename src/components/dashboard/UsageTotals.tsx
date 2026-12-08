import { useId, useMemo, useState } from 'react';
import type { DataStore } from '../../data/dataStore';
import {
  EMISSION_FACTOR_TABLE,
  activityKeyOf,
  calculateFootprint,
  compareDateKeys,
  roundDisplay,
  summarizeDays,
  usageDateOf,
  usageTotals,
  type ActivityEntry,
  type Footprint,
  type ReportingPeriod,
  type UsageDay,
} from '../../domain';
import { useAppState } from '../../state';
import { describeEntry, newestFirst } from '../entrySummary';
import { CaretDownIcon } from '../icons';
import { CategorySplitBar } from './CategorySplitBar';
import { formatKg } from './chartData';
import { SourceList, type SourceItem } from './ContributorList';
import { dayLabel, dayMonth } from './dateLabels';
import { EntryList } from './EntryList';
import { useEntryUndo } from './entryUndo';
import './usageTotals.css';

export interface UsageTotalsProps {
  /** Today's local date key; days before it are listed under "Earlier days". */
  today: string;
  store: DataStore;
}

const VISIBLE_DAYS = 7;

const PROJECTION_LABELS: Array<[ReportingPeriod, string]> = [
  ['day', 'A day'],
  ['week', 'A week'],
  ['month', 'A month'],
  ['year', 'A year'],
];

const countText = (n: number, one: string, many: string) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;

/**
 * The biggest sources of the average logged day, grouped by activity so an activity logged on several
 * days is listed once. Uses the average-day footprint that ranks AppState.ranking.topEntries.
 */
function averageDaySources(entries: ActivityEntry[], footprint: Footprint): SourceItem[] {
  const byId = new Map(entries.map((e) => [e.id, e]));
  const groups = new Map<string, { entry: ActivityEntry; kg: number; dates: Set<string> }>();
  let total = 0;
  for (const result of footprint.entryResults) {
    const entry = byId.get(result.entryId);
    if (!entry || result.excluded || !(result.kgCo2ePrecise > 0)) continue;
    total += result.kgCo2ePrecise;
    const key = activityKeyOf(entry);
    const group = groups.get(key);
    if (group) {
      group.kg += result.kgCo2ePrecise;
      group.dates.add(usageDateOf(entry));
    } else {
      groups.set(key, { entry, kg: result.kgCo2ePrecise, dates: new Set([usageDateOf(entry)]) });
    }
  }
  return [...groups]
    .map(([key, g]) => ({
      id: key,
      category: g.entry.category,
      title: describeEntry(g.entry).title,
      detail: `Logged on ${countText(g.dates.size, 'day', 'days')}`,
      kgCo2e: roundDisplay(g.kg),
      percent: total > 0 ? Math.round((g.kg / total) * 1000) / 10 : 0,
    }))
    .filter((item) => item.kgCo2e > 0)
    .sort((a, b) => b.kgCo2e - a.kgCo2e || a.title.localeCompare(b.title))
    .slice(0, 3);
}

/**
 * "Your total so far" in the signed-in daily log: the total of every logged day, what it adds up to
 * if the usage continues (Req 3.7), the Category split, the biggest sources on an average day and
 * the earlier days with their entries.
 */
export function UsageTotals({ today, store }: UsageTotalsProps) {
  const { entries, footprint } = useAppState();
  const { pending } = useEntryUndo();
  const titleId = useId();
  const totals = useMemo(() => usageTotals(entries, EMISSION_FACTOR_TABLE), [entries]);
  const days = useMemo(() => summarizeDays(entries, EMISSION_FACTOR_TABLE), [entries]);
  const sources = useMemo(() => averageDaySources(entries, footprint), [entries, footprint]);

  const earlier = useMemo(() => {
    const before = days.filter((d) => compareDateKeys(d.date, today) < 0);
    // A day whose last entry was just deleted stays listed while its Undo is offered.
    const undoDate = pending?.listKey.startsWith('day-') ? pending.listKey.slice(4) : null;
    if (undoDate && compareDateKeys(undoDate, today) < 0 && !before.some((d) => d.date === undoDate)) {
      const placeholder: UsageDay = { date: undoDate, entries: [], footprint: calculateFootprint([], EMISSION_FACTOR_TABLE, 'day') };
      return [...before, placeholder].sort((a, b) => compareDateKeys(b.date, a.date));
    }
    return before;
  }, [days, today, pending]);

  const empty = entries.length === 0;

  return (
    <section className="dash-card ut" aria-labelledby={titleId}>
      <h2 className="dash-title" id={titleId}>
        Your total so far
      </h2>
      {empty ? (
        <p className="dash-text">Your total, projections and history appear after your first entry.</p>
      ) : (
        <>
          <div className="ut-summary">
            <p className="ut-total">
              <span className="ut-number">{formatKg(totals.totalKgCo2e)}</span>
              <span className="ut-unit">kg CO2e</span>
            </p>
            {totals.firstDate && (
              <p className="dash-caption">
                since {dayMonth(totals.firstDate, today)} · {countText(totals.loggedDays, 'logged day', 'logged days')}
              </p>
            )}
          </div>

          <div className="ut-block">
            <h3 className="dash-subtitle">If you keep this up</h3>
            <dl className="ut-tiles">
              {PROJECTION_LABELS.map(([period, label]) => (
                <div key={period} className="ut-tile">
                  <dt className="ut-tile-label">{label}</dt>
                  <dd className="ut-tile-value">
                    <span className="ut-tile-number">{formatKg(totals.projections[period])}</span>
                    <span className="ut-tile-unit">kg CO2e</span>
                  </dd>
                </div>
              ))}
            </dl>
            <p className="dash-caption">
              {totals.loggedDays === 1
                ? 'Based on 1 logged day. Log a few more days for a steadier estimate.'
                : `Based on your average across ${countText(totals.loggedDays, 'logged day', 'logged days')}.`}
            </p>
          </div>

          <CategorySplitBar subtotals={totals.categorySubtotals} />

          {sources.length > 0 && (
            <div className="ut-block">
              <h3 className="dash-subtitle">Biggest sources on an average day</h3>
              <SourceList items={sources} label="Biggest sources on an average day" />
            </div>
          )}
        </>
      )}
      {(!empty || earlier.length > 0) && <EarlierDays days={earlier} today={today} store={store} />}
    </section>
  );
}

interface EarlierDaysProps {
  days: UsageDay[];
  today: string;
  store: DataStore;
}

/** Logged days before today, newest first, each with its total, split and a disclosure with its entries. */
function EarlierDays({ days, today, store }: EarlierDaysProps) {
  const { pending } = useEntryUndo();
  const baseId = useId();
  const [showAll, setShowAll] = useState(false);
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set());
  const listId = `${baseId}-days`;
  const shown = showAll ? days : days.slice(0, VISIBLE_DAYS);

  const toggle = (date: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(date)) next.delete(date);
      else next.add(date);
      return next;
    });

  return (
    <div className="ut-block">
      <h3 className="dash-subtitle">Earlier days</h3>
      {days.length === 0 ? (
        <p className="dash-text">Nothing logged before today yet.</p>
      ) : (
        <ul className="ud-list" id={listId}>
          {shown.map((day) => {
            const listKey = `day-${day.date}`;
            const label = dayLabel(day.date, today);
            const isOpen = open.has(day.date) || pending?.listKey === listKey;
            const panelId = `${baseId}-${day.date}`;
            return (
              <li key={day.date} className="ud-day">
                <div className="ud-head">
                  <span className="ud-date">{label}</span>
                  <span className="ud-total">
                    {formatKg(day.footprint.totalKgCo2e)} kg<span className="sr-only"> CO2e</span>
                  </span>
                </div>
                <CategorySplitBar subtotals={day.footprint.categorySubtotals} legend={false} />
                <div className="ud-foot">
                  <span className="dash-caption">{countText(day.entries.length, 'entry', 'entries')}</span>
                  <button
                    type="button"
                    className="ud-toggle"
                    aria-expanded={isOpen}
                    aria-controls={panelId}
                    onClick={() => toggle(day.date)}
                  >
                    {isOpen ? 'Hide entries' : 'Show entries'}
                    <span className="sr-only"> for {label}</span>
                    <CaretDownIcon className="ud-caret" size={16} weight="regular" aria-hidden="true" focusable="false" />
                  </button>
                </div>
                <div id={panelId} className="ud-panel" hidden={!isOpen}>
                  {isOpen && (
                    <EntryList
                      entries={newestFirst(day.entries)}
                      period="day"
                      store={store}
                      label={`Entries for ${label}`}
                      listKey={listKey}
                      fixedPeriod="day"
                    />
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {days.length > VISIBLE_DAYS && (
        <button
          type="button"
          className="ud-more"
          aria-expanded={showAll}
          aria-controls={listId}
          onClick={() => setShowAll((x) => !x)}
        >
          {showAll ? 'Show fewer days' : `Show ${days.length - VISIBLE_DAYS} older days`}
        </button>
      )}
    </div>
  );
}
