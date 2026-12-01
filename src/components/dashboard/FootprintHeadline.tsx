import { useEffect, useRef, useState } from 'react';
import { GLOBAL_AVERAGE_REFERENCE, normalizePeriod } from '../../domain';
import { duration, easingPoints } from '../../design-system/tokens';
import { useReducedMotion } from '../../design-system/motion';
import { useAppState } from '../../state';
import './footprintHeadline.css';

/** Target of the empty-state link; the Entry_Form container should carry this id. */
export const ENTRY_FORM_ANCHOR = '#entry-form';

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
  n.toLocaleString(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits });

export function FootprintHeadline() {
  const { footprint, entries } = useAppState();
  const reduced = useReducedMotion();
  const total = footprint.totalKgCo2e;
  const shown = useCountUp(total, reduced);
  const period = PERIOD_LABEL[footprint.reportingPeriod];

  if (entries.length === 0) {
    return (
      <section className="fh fh--empty" aria-labelledby="fh-title">
        <h2 className="fh-label" id="fh-title">
          Your carbon footprint
        </h2>
        <p className="fh-empty-text">No activities yet. Add your first activity to see your footprint.</p>
        <a className="fh-cta" href={ENTRY_FORM_ANCHOR}>
          Add an activity
        </a>
        <p className="fh-status" role="status" aria-live="polite" />
      </section>
    );
  }

  const annualTonnes = normalizePeriod(total, footprint.reportingPeriod, 'year') / 1000;
  const ref = GLOBAL_AVERAGE_REFERENCE;

  return (
    <section className="fh" aria-labelledby="fh-title">
      <h2 className="fh-label" id="fh-title">
        Your carbon footprint per {period}
      </h2>
      <p className="fh-total" aria-hidden="true">
        <span className="fh-number">{fmt(shown, 1)}</span>
        <span className="fh-unit">kg CO2e</span>
      </p>
      {/* Announces only the settled value, not each animation frame. */}
      <p className="fh-status" role="status" aria-live="polite" aria-atomic="true">
        Your footprint is {fmt(total, 1)} kilograms of CO2e per {period}.
      </p>
      <p className="fh-annual">
        About <strong>{fmt(annualTonnes, 2)} tonnes CO2e</strong> per year.
      </p>
      <p className="fh-reference">
        Global average: {fmt(ref.tonnesCo2ePerYear, 1)} tonnes CO2e per person per year ({ref.year}). Source:{' '}
        {ref.source}.
      </p>
    </section>
  );
}
