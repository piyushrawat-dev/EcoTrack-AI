import { useId } from 'react';
import type { DataStore } from '../../data/dataStore';
import { REPORTING_PERIODS, type ReportingPeriod } from '../../domain';
import { GuestModeNotice, SyncStatusIndicator } from '../../auth/AccountControls';
import { useAppState } from '../../state';
import { EntryForm } from '../EntryForm';
import { CategoryBreakdownChart } from './CategoryBreakdownChart';
import { ContributorList } from './ContributorList';
import { ExportControl } from './ExportControl';
import { FactorTableNotice } from './FactorTableNotice';
import { FootprintHeadline } from './FootprintHeadline';
import { RecommendationList } from './RecommendationList';
import { DashboardSection } from './SectionBoundary';
import { TrendChart } from './TrendChart';
import './dashboard.css';

export interface DashboardProps {
  store: DataStore;
}

const PERIOD_LABELS: Record<ReportingPeriod, string> = {
  day: 'Day',
  week: 'Week',
  month: 'Month',
  year: 'Year',
};

/** Assembles the Dashboard sections, each isolated by its own boundary (Req 14.4). */
export function Dashboard({ store }: DashboardProps) {
  const { period, setPeriod } = useAppState();
  const periodId = useId();

  return (
    <div className="dashboard">
      <GuestModeNotice />
      <SyncStatusIndicator store={store} />
      <div className="dashboard-toolbar">
        <label htmlFor={periodId}>Reporting period</label>
        <select
          id={periodId}
          className="dashboard-select"
          value={period}
          onChange={(e) => setPeriod(e.target.value as ReportingPeriod)}
        >
          {REPORTING_PERIODS.map((p) => (
            <option key={p} value={p}>
              {PERIOD_LABELS[p]}
            </option>
          ))}
        </select>
      </div>

      <DashboardSection title="footprint">
        <FootprintHeadline />
      </DashboardSection>
      <DashboardSection title="category breakdown">
        <CategoryBreakdownChart />
      </DashboardSection>
      <DashboardSection title="trend">
        <TrendChart />
      </DashboardSection>
      <DashboardSection title="top contributors">
        <ContributorList />
      </DashboardSection>
      <DashboardSection title="recommendations">
        <RecommendationList />
      </DashboardSection>
      <section id="entry-form" aria-label="Add activity" tabIndex={-1}>
        <EntryForm store={store} />
      </section>
      <DashboardSection title="export and data">
        <ExportControl store={store} />
      </DashboardSection>
      <DashboardSection title="emission factors">
        <FactorTableNotice />
      </DashboardSection>
    </div>
  );
}


