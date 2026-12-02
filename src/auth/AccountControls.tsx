import { useEffect, useState } from 'react';
import { ACCOUNT_HREF, SIGN_IN_HREF, SIGN_UP_HREF, SYNC_STATUS_HREF } from '../home/useRoute';
import type { DataStore } from '../data/dataStore';
import type { RemoteDataStore, SyncStatus } from '../data/remoteStore';
import { useAuth } from './AuthContext';
import './screens/authScreens.css';

export function isRemoteStore(store: DataStore): store is RemoteDataStore {
  return 'subscribeStatus' in store && 'getStatus' in store;
}

/** Guest: "Sign in" link. Signed in: email, account link and sign out. Nothing while restoring or unconfigured. */
export function AuthControls() {
  const { state, service } = useAuth();
  if (!state.configured || state.mode === 'restoring') return null;
  if (state.mode === 'guest') return <SignInControl />;
  return (
    <div className="account-menu">
      <span className="account-menu-email" title={state.user.email}>{state.user.email}</span>
      <a className="auth-btn auth-btn--ghost" href={ACCOUNT_HREF}>Account</a>
      <button type="button" className="auth-btn auth-btn--ghost" onClick={() => void service.signOut()}>
        Sign out
      </button>
    </div>
  );
}

export function SignInControl() {
  return (
    <a className="auth-btn auth-btn--ghost" href={SIGN_IN_HREF}>
      Sign in
    </a>
  );
}

const LABELS: Record<SyncStatus['state'], string> = {
  synced: 'All changes saved to your account',
  syncing: 'Syncing…',
  pending: 'Changes waiting to sync',
  offline: 'Offline. Changes will sync when you reconnect',
};

export function useSyncStatus(store: DataStore): SyncStatus | null {
  const remote = isRemoteStore(store) ? store : null;
  const [status, setStatus] = useState<SyncStatus | null>(remote ? remote.getStatus() : null);
  useEffect(() => {
    if (!remote) {
      setStatus(null);
      return;
    }
    setStatus(remote.getStatus());
    const unsub = remote.subscribeStatus(setStatus);
    const onOnline = () => void remote.sync();
    window.addEventListener('online', onOnline);
    return () => {
      unsub();
      window.removeEventListener('online', onOnline);
    };
  }, [remote]);
  return status;
}

/** Sync state plus a notice when a newer remote version replaced a local edit. Renders nothing for guests. */
export function SyncStatusIndicator({ store }: { store: DataStore }) {
  const status = useSyncStatus(store);
  if (!status) return null;
  return (
    <div>
      <p className="sync-status" data-state={status.state} role="status">
        <span className="sync-status-dot" aria-hidden="true" />
        <span>
          {LABELS[status.state]}
          {status.pending > 0 ? ` (${status.pending})` : ''}
        </span>
        <a className="auth-link" href={SYNC_STATUS_HREF}>Details</a>
      </p>
      {status.conflicts > 0 && isRemoteStore(store) && (
        <p className="auth-alert" role="status">
          {status.conflicts === 1 ? 'One change was' : `${status.conflicts} changes were`} replaced by a newer version saved on another device.{' '}
          <button type="button" className="auth-toggle" onClick={() => store.acknowledgeConflicts()}>
            Dismiss
          </button>
        </p>
      )}
    </div>
  );
}

/** Dashboard notice for guests. Only shown when accounts are configured, so there are no dead links. */
export function GuestModeNotice() {
  const { state } = useAuth();
  if (!state.configured || state.mode !== 'guest') return null;
  return (
    <p className="guest-notice">
      You are using EcoTrack AI as a guest. Your data stays on this device.{' '}
      <a className="auth-link" href={SIGN_UP_HREF}>Create an account</a> to keep it in sync.
    </p>
  );
}
