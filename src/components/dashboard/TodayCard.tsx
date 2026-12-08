import { useEffect, useId, useMemo, useState } from 'react';
import type { DataStore } from '../../data/dataStore';
import { EMISSION_FACTOR_TABLE, calculateFootprint, usageDateOf } from '../../domain';
import { useReducedMotion } from '../../design-system/motion';
import { useAppState } from '../../state';
import { newestFirst } from '../entrySummary';
import { CalendarBlankIcon, PlusIcon } from '../icons';
import { CategorySplitBar } from './CategorySplitBar';
import { longDate } from './dateLabels';
import { EntryList } from './EntryList';
import { useEntryUndo } from './entryUndo';
import { focusEntryForm } from './focusEntryForm';
import { useCountUp } from './FootprintHeadline';
import { GlobalComparison } from './GlobalComparison';
import './footprintHeadline.css';
import './todayCard.css';

export interface TodayCardProps {
  /** Today's local date key; the dashboard updates it at midnight. */
  today: string;
  store: DataStore;
}

const fmt = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/**
 * "Today" in the signed-in daily log: today's footprint (counting up on first load), the comparison
 * with the global daily average, the Category split and the entries logged today.
 */
export function TodayCard({ today, store }: TodayCardProps) {
  const { entries } = useAppState();
  const { pending } = useEntryUndo();
  const reduced = useReducedMotion();
  const titleId = useId();
  const todays = useMemo(() => newestFirst(entries.filter((e) => usageDateOf(e) === today)), [entries, today]);
  const footprint = useMemo(() => calculateFootprint(todays, EMISSION_FACTOR_TABLE, 'day'), [todays]);
  const total = footprint.totalKgCo2e;
  // Starts at 0 so today's total counts up on first load; under reduced motion it shows at once.
  const [target, setTarget] = useState(() => (reduced ? total : 0));
  useEffect(() => {
    setTarget(total);
  }, [total]);
  const shown = useCountUp(target, reduced);
  const hasToday = todays.length > 0;
  const undoHere = pending?.listKey === 'today';

  return (
    <div className="dash-hero">
      <section className={`dash-card fh tc${hasToday ? '' : ' fh--empty'}`} aria-labelledby={titleId}>
        <div className="dash-head">
          <h2 className="dash-title" id={titleId}>
            Today
          </h2>
          <p className="dash-caption tc-date">
            <CalendarBlankIcon size={16} weight="regular" aria-hidden="true" focusable="false" />
            {longDate(today)}
          </p>
        </div>
        <p className="fh-total" aria-hidden="true">
          <span className="fh-number">{fmt(shown)}</span>
          <span className="fh-unit">kg CO2e</span>
        </p>
        <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">
          Today's footprint is {fmt(total)} kilograms of CO2e.
        </p>
        {hasToday ? (
          <>
            <GlobalComparison kgCo2e={total} basis="day" />
            <CategorySplitBar subtotals={footprint.categorySubtotals} />
          </>
        ) : (
          <>
            <p className="dash-text">Nothing logged today yet.</p>
            <button type="button" className="dash-button" onClick={focusEntryForm}>
              <PlusIcon size={18} weight="regular" aria-hidden="true" focusable="false" />
              Add today's first activity
            </button>
          </>
        )}
        {(hasToday || undoHere) && (
          <div className="tc-log">
            <h3 className="dash-subtitle">Logged today</h3>
            <EntryList
              entries={todays}
              period="day"
              store={store}
              label="Logged today"
              listKey="today"
              fixedPeriod="day"
            />
          </div>
        )}
      </section>
    </div>
  );
}
