import type { DataStore } from '../data/dataStore';
import { APP_HREF } from '../home/useRoute';
import { useAuth } from './AuthContext';
import { SyncStatusIndicator, isRemoteStore } from './AccountControls';

/** Minimal account page: email, sign out and sync state. */
export function AccountPage({ store }: { store: DataStore }) {
  const { state, service } = useAuth();
  if (state.mode !== 'signedIn') return null;
  return (
    <section className="account-page" aria-labelledby="account-title">
      <h2 id="account-title">Account</h2>
      {state.user.displayName && (
        <p>Name: <strong>{state.user.displayName}</strong></p>
      )}
      <p>Signed in as <strong>{state.user.email}</strong></p>
      {isRemoteStore(store) && <SyncStatusIndicator store={store} />}
      <div className="auth-actions">
        <button type="button" className="auth-btn" onClick={() => void service.signOut()}>Sign out</button>
        <a className="auth-btn auth-btn--ghost" href={APP_HREF}>Back to the dashboard</a>
      </div>
    </section>
  );
}
