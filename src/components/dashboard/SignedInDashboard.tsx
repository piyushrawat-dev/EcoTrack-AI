import { useEffect, useState } from 'react';
import type { DataStore } from '../../data/dataStore';
import { SyncStatusIndicator } from '../../auth/AccountControls';
import { todayKey } from '../../domain';
import { useAppState } from '../../state';
import { AskEcoTrack } from '../assistant/AskEcoTrack';
import { EntryForm } from '../EntryForm';
import { DataControls } from './DataControls';
import { EntryUndoProvider } from './entryUndo';
import { FactorTableNotice } from './FactorTableNotice';
import { RecommendationList } from './RecommendationList';
import { DashboardSection } from './SectionBoundary';
import { TodayCard } from './TodayCard';
import { UsageTotals } from './UsageTotals';
import './dashboard.css';

export interface SignedInDashboardProps {
  store: DataStore;
}

/** Today's local date key. Re-renders just after the next local midnight, so "today" rolls over. */
function useTodayKey(): string {
  const [today, setToday] = useState(() => todayKey());
  useEffect(() => {
    const now = new Date();
    const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 1);
    const timer = setTimeout(() => setToday(todayKey()), Math.max(1000, nextMidnight.getTime() - now.getTime()));
    return () => clearTimeout(timer);
  }, [today]);
  return today;
}

/**
 * The signed-in daily log ("Your footprint"): today's footprint, Add to today, ways to cut it, the
 * total so far with projections and history, and the data action, with Ask EcoTrack beside the form.
 * There is no period selector: every entry is saved for today as a day entry.
 */
export function SignedInDashboard({ store }: SignedInDashboardProps) {
  const { entries } = useAppState();
  const today = useTodayKey();

  return (
    <EntryUndoProvider>
      <div className="dash dash--signed-in">
        <div className="dash-notices">
          <SyncStatusIndicator store={store} />
          <FactorTableNotice />
        </div>

        <DashboardSection title="today">
          <TodayCard today={today} store={store} />
        </DashboardSection>

        <div className="dash-rail">
          <div id="entry-form" className="dash-form">
            <EntryForm store={store} heading="Add to today" fixedPeriod="day" usageDate={today} />
          </div>
          <AskEcoTrack variant="inline" />
        </div>

        {entries.length > 0 && (
          <DashboardSection title="ways to cut it">
            <RecommendationList variant="daily" />
          </DashboardSection>
        )}

        <DashboardSection title="your total so far">
          <UsageTotals today={today} store={store} />
        </DashboardSection>

        <DashboardSection title="your data">
          <DataControls store={store} />
        </DashboardSection>
      </div>
    </EntryUndoProvider>
  );
}
