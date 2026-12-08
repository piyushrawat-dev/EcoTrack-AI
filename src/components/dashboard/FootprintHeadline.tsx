import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { normalizePeriod } from '../../domain';
import { duration, easingPoints } from '../../design-system/tokens';
import { useReducedMotion } from '../../design-system/motion';
import { useAppState } from '../../state';
import { PlusIcon } from '../icons';
import { buildTrendData, formatKg } from './chartData';
import { focusEntryForm } from './focusEntryForm';
import { GlobalComparison } from './GlobalComparison';
import { PeriodSwitch } from './PeriodSwitch';
import './footprintHeadline.css';

const PERIOD_LABEL = { day: 'day', week: 'week', month: 'month', year: 'year' } as const;

/** Cubic-bezier easing (x1,y1,x2,y2) evaluated for progress t in [0,1]. */
function bezier([x1, y1, x2, y2]: readonly [number, number, number, number], t: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;
  let s = t;
  for (let i = 0; i < 8; i++) {
    const x = ((ax * s + bx) * s + cx) * s - t;
    const dx = (3 * ax * s + 2 * bx) * s + cx;
    if (Math.abs(x) < 1e-5 || dx === 0) break;
    s -= x / dx;
  }
  return ((ay * s + by) * s + cy) * s;
}

/**
 * Animates from the previously displayed value to `target` over at most
 * `duration.countUp` (Req 11.1). Under reduced motion the final value is
 * returned immediately (Req 11.7).
 */
export function useCountUp(target: number, reduced: boolean): number {
  const [value, setValue] = useState(target);
  const current = useRef(target);

  useEffect(() => {
    if (reduced || typeof requestAnimationFrame === 'undefined') {
      current.current = target;
      setValue(target);
      return;
    }
    const from = current.current;
    if (from === target) return;
    const start = performance.now();
    // Entrance count-up from 0 may take up to 1.2 s (Req 11.1); later changes take at most 600 ms (Req 11.2).
    const span = from === 0 ? duration.countUp : duration.slow;
    let raf = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / span);
      const next = t >= 1 ? target : from + (target - from) * bezier(easingPoints.emphasized, t);
      current.current = next;
      setValue(next);
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, reduced]);

  return value;
}

const fmt = (n: number, digits: number) =>
  n.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });

/**
 * The guest calculator's Total card (Req 3.1, 3.5, 3.6): the period switch, the total for the period
 * (counting up on first load, Req 11.1), the same usage over the other periods, the yearly figure and
 * the global comparison. Without entries it shows 0.0 kg CO2e and a button to the form.
 */
export function FootprintHeadline() {
  const { footprint, entries, period, setPeriod } = useAppState();
  const reduced = useReducedMotion();
  const titleId = useId();
  const total = footprint.totalKgCo2e;
  // Starts at 0 so the first total counts up over 1.2 s; under reduced motion it shows at once.
  const [target, setTarget] = useState(() => (reduced ? total : 0));
  useEffect(() => {
    setTarget(total);
  }, [total]);
  const shown = useCountUp(target, reduced);
  const word = PERIOD_LABEL[footprint.reportingPeriod];
  const trend = useMemo(() => buildTrendData(entries), [entries]);

  if (entries.length === 0) {
    return (
      <div className="dash-hero">
        <section className="dash-card fh fh--empty" aria-labelledby={titleId}>
          <h2 className="dash-title" id={titleId}>
            Total per {word}
          </h2>
          <p className="fh-total">
            <span className="fh-number">0.0</span>
            <span className="fh-unit">kg CO2e</span>
          </p>
          <p className="dash-text fh-empty-text">
            Nothing added yet. Add your usage to see your footprint, what drives it and ways to cut it.
          </p>
          <button type="button" className="dash-button" onClick={focusEntryForm}>
            <PlusIcon size={18} weight="regular" aria-hidden="true" focusable="false" />
            Add your first activity
          </button>
        </section>
      </div>
    );
  }

  const annualKg = normalizePeriod(total, footprint.reportingPeriod, 'year');
  const others = trend.filter((p) => p.period !== footprint.reportingPeriod);

  return (
    <div className="dash-hero">
      <section className="dash-card fh" aria-labelledby={titleId}>
        <PeriodSwitch value={period} onChange={setPeriod} />
        <h2 className="dash-title fh-title" id={titleId}>
          Total per {word}
        </h2>
        <p className="fh-total" aria-hidden="true">
          <span className="fh-number">{fmt(shown, 1)}</span>
          <span className="fh-unit">kg CO2e</span>
        </p>
        {/* Announces only the settled value, not each animation frame. */}
        <p className="fh-status sr-only" role="status" aria-live="polite" aria-atomic="true">
          Your footprint is {fmt(total, 1)} kilograms of CO2e per {word}.
        </p>
        <ul className="fh-equivalents" aria-label="The same usage over other periods">
          {others.map((p) => (
            <li key={p.period} className="fh-eq">
              <span className="fh-eq-label">Per {PERIOD_LABEL[p.period]}</span>
              <span className="fh-eq-value">{formatKg(p.kgCo2e)} kg</span>
            </li>
          ))}
        </ul>
        <p className="fh-annual">
          About <strong>{fmt(annualKg / 1000, 2)} t CO2e</strong> a year
        </p>
        <GlobalComparison kgCo2e={annualKg} basis="year" />
      </section>
    </div>
  );
}
