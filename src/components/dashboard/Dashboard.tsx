import { useEffect } from 'react';
import type { DataStore } from '../../data/dataStore';
import { useAuth } from '../../auth/AuthContext';
import { focusChat, takeFocusRequest } from '../shell/focusRequest';
import { GuestDashboard } from './GuestDashboard';
import { SignedInDashboard } from './SignedInDashboard';
import './dashboard.css';

export interface DashboardProps {
  store: DataStore;
}

/**
 * The dashboard at #/app. Guests get the period calculator; signed-in users get the daily usage log
 * (plan 1.2). Each section is isolated by its own boundary (Req 14.4). When the navbar's "Ask EcoTrack"
 * link was used on another page, the chat input is focused once the dashboard is on screen.
 */
export function Dashboard({ store }: DashboardProps) {
  const { state } = useAuth();

  useEffect(() => {
    if (takeFocusRequest() === 'chat') focusChat();
  }, []);

  return state.mode === 'signedIn' ? <SignedInDashboard store={store} /> : <GuestDashboard store={store} />;
}