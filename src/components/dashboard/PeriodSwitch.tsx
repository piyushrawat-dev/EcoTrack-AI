import { useId } from 'react';
import { REPORTING_PERIODS, type ReportingPeriod } from '../../domain';
import './periodSwitch.css';

const LABELS: Record<ReportingPeriod, string> = { day: 'Day', week: 'Week', month: 'Month', year: 'Year' };

export interface PeriodSwitchProps {
  value: ReportingPeriod;
  onChange: (period: ReportingPeriod) => void;
}

/**
 * Segmented control for the guest calculator's totals: four equal radios in a pill track with a thumb
 * that slides to the selected one. Native radios, so arrow keys move the selection.
 */
export function PeriodSwitch({ value, onChange }: PeriodSwitchProps) {
  const name = useId();
  const index = Math.max(0, REPORTING_PERIODS.indexOf(value));
  return (
    <fieldset className="ps">
      <legend className="ps-legend">Show totals per</legend>
      <div className="ps-track" style={{ ['--ps-index' as string]: index }}>
        <span className="ps-thumb" aria-hidden="true" />
        {REPORTING_PERIODS.map((p) => (
          <label key={p} className="ps-option">
            <input type="radio" name={name} value={p} checked={p === value} onChange={() => onChange(p)} />
            <span className="ps-face">{LABELS[p]}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
