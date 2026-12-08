import { useId, useMemo } from 'react';
import type { DataStore } from '../../data/dataStore';
import { GuestModeNotice } from '../../auth/AccountControls';
import { useAppState } from '../../state';
import { EntryForm } from '../EntryForm';
import { newestFirst } from '../entrySummary';
import { CategoryBreakdownChart } from './CategoryBreakdownChart';
import { ContributorList } from './ContributorList';
import { DataControls } from './DataControls';
import { EntryList } from './EntryList';
import { EntryUndoProvider, useEntryUndo } from './entryUndo';
import { FactorTableNotice } from './FactorTableNotice';
import { FootprintHeadline } from './FootprintHeadline';
import { RecommendationList } from './RecommendationList';
import { DashboardSection } from './SectionBoundary';
import './dashboard.css';

export interface GuestDashboardProps {
  store: DataStore;
}

/**
 * The guest "Footprint calculator": pick a period, add usage, see the total and what drives it, then the
 * AI recommendations, the activities and the data action. DOM order is the reading order; from 1024px
 * the total and the form sit side by side, with what drives it under the total.
 */
export function GuestDashboard({ store }: GuestDashboardProps) {
  return (
    <EntryUndoProvider>
      <GuestDashboardContent store={store} />
    </EntryUndoProvider>
  );
}

function GuestDashboardContent({ store }: GuestDashboardProps) {
  const { entries, period } = useAppState();
  const { pending } = useEntryUndo();
  const driversId = useId();
  const activitiesId = useId();
  const sorted = useMemo(() => newestFirst(entries), [entries]);
  const hasEntries = entries.length > 0;

  return (
    <div className="dash dash--guest">
      <div className="dash-notices">
        <GuestModeNotice />
        <FactorTableNotice />
      </div>

      <div className={`dash-lead${hasEntries ? '' : ' dash-lead--solo'}`}>
        <div className="dash-result">
          <DashboardSection title="footprint">
            <FootprintHeadline />
          </DashboardSection>
        </div>

        <div id="entry-form" className="dash-form">
          <EntryForm store={store} heading="Add an activity" defaultPeriod={period} />
        </div>

        {hasEntries && (
          <section className="dash-card drivers-card dash-drivers" aria-labelledby={driversId}>
            <h2 className="dash-title" id={driversId}>
              What drives it
            </h2>
            <div className="drivers">
              <DashboardSection title="category breakdown">
                <CategoryBreakdownChart />
              </DashboardSection>
              <DashboardSection title="top sources">
                <ContributorList />
              </DashboardSection>
            </div>
          </section>
        )}
      </div>

      <DashboardSection title="AI recommendations">
        <RecommendationList variant="period" />
      </DashboardSection>
      {(hasEntries || pending?.listKey === 'activities') && (
        <DashboardSection title="your activities">
          <section className="dash-card" aria-labelledby={activitiesId}>
            <div className="dash-head">
              <h2 className="dash-title" id={activitiesId}>
                Your activities
              </h2>
              {hasEntries && <p className="dash-caption">kg CO2e per {period}</p>}
            </div>
            <EntryList entries={sorted} period={period} store={store} label="Your activities" listKey="activities" />
          </section>
        </DashboardSection>
      )}

      <DashboardSection title="your data">
        <DataControls store={store} />
      </DashboardSection>
    </div>
  );
}
