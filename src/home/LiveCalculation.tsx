import { useEffect, useId, useState } from 'react';
import { CategoryIcon } from '../components/CategoryIcon';
import { CATEGORY_META } from '../components/categoryMeta';
import { useCountUp } from '../components/dashboard/FootprintHeadline';
import { useReducedMotion } from '../design-system/motion';
import { REPORTING_PERIODS, type Category, type ReportingPeriod } from '../domain';
import { HERO_INPUTS, calculateDemo, factorFor, type DemoInputs } from './sampleEntries';

interface Row {
  field: keyof DemoInputs;
  category: Category;
  entryId: string;
  label: string;
  unit: string;
  matchKey: string;
  min: number;
  max: number;
  step: number;
}

const ROWS: readonly Row[] = [
  { field: 'electricityKwh', category: 'electricity', entryId: 'demo-electricity', label: 'Grid electricity', unit: 'kWh', matchKey: 'electricity.grid', min: 0, max: 200, step: 5 },
  { field: 'carKm', category: 'transportation', entryId: 'demo-transportation', label: 'Petrol car', unit: 'km', matchKey: 'transportation.car_petrol', min: 0, max: 500, step: 10 },
  { field: 'beefKg', category: 'products', entryId: 'demo-products', label: 'Beef', unit: 'kg', matchKey: 'products.beef', min: 0, max: 3, step: 0.1 },
  { field: 'landfillKg', category: 'waste', entryId: 'demo-waste', label: 'Landfill waste', unit: 'kg', matchKey: 'waste.landfill', min: 0, max: 20, step: 0.5 },
];

const PERIOD_LABEL: Record<ReportingPeriod, string> = { day: 'Day', week: 'Week', month: 'Month', year: 'Year' };
const fmt = (n: number, digits = 1) =>
  n.toLocaleString(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits });

/**
 * Interactive demo that runs the app's own `calculateFootprint` over weekly inputs.
 * Nothing is stored or sent anywhere.
 */
export function LiveCalculation() {
  const [inputs, setInputs] = useState<DemoInputs>(HERO_INPUTS);
  const [period, setPeriod] = useState<ReportingPeriod>('week');
  const reduced = useReducedMotion();
  const groupId = useId();
  const { footprint } = calculateDemo(inputs, period);
  const shown = useCountUp(footprint.totalKgCo2e, reduced);
  const maxRow = Math.max(...footprint.entryResults.map((r) => r.kgCo2ePrecise), 0.0001);
  const byId = new Map(footprint.entryResults.map((r) => [r.entryId, r]));

  return (
    <div className="calc">
      <div className="calc-inputs">
        <p className="calc-hint" id={`${groupId}-hint`}>
          Recorded per week. Move a slider and the result below is recalculated by the same function the dashboard uses.
        </p>
        {ROWS.map((row) => {
          const id = `${groupId}-${row.field}`;
          const factor = factorFor(row.matchKey);
          return (
            <div className="calc-field" key={row.field} style={{ ['--cat' as string]: CATEGORY_META[row.category].colorVar }}>
              <label htmlFor={id} className="calc-label">
                <CategoryIcon category={row.category} size={20} />
                <span>{row.label}</span>
              </label>
              <input
                id={id}
                className="calc-range"
                type="range"
                min={row.min}
                max={row.max}
                step={row.step}
                value={inputs[row.field]}
                aria-describedby={`${groupId}-hint`}
                onChange={(e) => setInputs((prev) => ({ ...prev, [row.field]: Number(e.target.value) }))}
              />
              <output htmlFor={id} className="calc-value">
                {fmt(inputs[row.field], row.step < 1 ? 1 : 0)} {row.unit}
                <span className="calc-factor">× {factor.value} kg CO2e per {factor.unit}</span>
              </output>
            </div>
          );
        })}
        <div className="calc-period" role="group" aria-label="Reporting period of the result">
          {REPORTING_PERIODS.map((p) => (
            <button
              key={p}
              type="button"
              className="calc-period-btn"
              aria-pressed={period === p}
              onClick={() => setPeriod(p)}
            >
              {PERIOD_LABEL[p]}
            </button>
          ))}
        </div>
      </div>

      <div className="calc-result" aria-live="polite" aria-atomic="true">
        <p className="calc-total-label">Your footprint per {period}</p>
        <p className="calc-total" aria-hidden="true">
          <span className="calc-number">{fmt(shown)}</span> <span className="calc-unit">kg CO2e</span>
        </p>
        <p className="calc-sr">
          The example footprint is {fmt(footprint.totalKgCo2e)} kilograms of CO2e per {period}.
        </p>
        <ul className="calc-bars">
          {ROWS.map((row) => {
            const result = byId.get(row.entryId);
            const kg = result?.kgCo2e ?? 0;
            const scale = result ? result.kgCo2ePrecise / maxRow : 0;
            return (
              <li key={row.field} style={{ ['--cat' as string]: CATEGORY_META[row.category].colorVar }}>
                <span className="calc-bar-name">{CATEGORY_META[row.category].label}</span>
                <span className="calc-bar-track" aria-hidden="true">
                  <span className="calc-bar-fill" style={{ transform: `scaleX(${scale})` }} />
                </span>
                <span className="calc-bar-kg">{fmt(kg)} kg</span>
              </li>
            );
          })}
        </ul>
        <p className="calc-note">
          Demo only. Nothing here is saved. Factors are from table version {footprint.factorTableVersion}.
        </p>
      </div>
    </div>
  );
}

/** Small ledger used in the hero: rows appear one by one, then the total counts up. */
export function HeroLedger() {
  const reduced = useReducedMotion();
  const { footprint } = calculateDemo(HERO_INPUTS, 'week');
  const [target, setTarget] = useState(reduced ? footprint.totalKgCo2e : 0);
  useEffect(() => {
    if (reduced) {
      setTarget(footprint.totalKgCo2e);
      return;
    }
    const t = window.setTimeout(() => setTarget(footprint.totalKgCo2e), 900);
    return () => window.clearTimeout(t);
  }, [reduced, footprint.totalKgCo2e]);
  const shown = useCountUp(target, reduced);
  const maxRow = Math.max(...footprint.entryResults.map((r) => r.kgCo2ePrecise));
  const byId = new Map(footprint.entryResults.map((r) => [r.entryId, r]));

  return (
    <figure className="ledger" aria-label="Example week, calculated with the app's emission factors">
      <figcaption className="ledger-cap">An example week</figcaption>
      <ul className="ledger-rows">
        {ROWS.map((row, i) => {
          const r = byId.get(row.entryId);
          if (!r) return null;
          const factor = factorFor(row.matchKey);
          return (
            <li
              key={row.field}
              className="ledger-row"
              style={{ ['--cat' as string]: CATEGORY_META[row.category].colorVar, ['--i' as string]: i }}
            >
              <span className="ledger-what">
                <CategoryIcon category={row.category} size={18} />
                <span>
                  {row.label}
                  <span className="ledger-math">
                    {HERO_INPUTS[row.field]} {row.unit} × {factor.value}
                  </span>
                </span>
              </span>
              <span className="ledger-kg">{fmt(r.kgCo2e)} kg</span>
              <span className="ledger-bar" aria-hidden="true">
                <span className="ledger-bar-fill" style={{ ['--s' as string]: r.kgCo2ePrecise / maxRow }} />
              </span>
            </li>
          );
        })}
      </ul>
      <p className="ledger-total">
        <span className="ledger-total-label">Total</span>
        <span className="ledger-total-num" aria-hidden="true">
          {fmt(shown)} <small>kg CO2e</small>
        </span>
        <span className="calc-sr">{fmt(footprint.totalKgCo2e)} kilograms of CO2e for the week.</span>
      </p>
    </figure>
  );
}
