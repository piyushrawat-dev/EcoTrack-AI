import { useCallback, useEffect, useMemo, useState } from 'react';
import { AccountPage } from './auth/AccountPage';
import { AuthControls } from './auth/AccountControls';
import { AuthProvider, ProtectedRoute, useAuth } from './auth/AuthContext';
import { MigrationPrompt } from './auth/MigrationPrompt';
import { PasswordResetRequestScreen } from './auth/screens/PasswordResetRequestScreen';
import { PasswordUpdateScreen } from './auth/screens/PasswordUpdateScreen';
import { SignInScreen } from './auth/screens/SignInScreen';
import { SignUpScreen } from './auth/screens/SignUpScreen';
import { AskEcoTrack } from './components/assistant/AskEcoTrack';
import { Dashboard } from './components/dashboard/Dashboard';
import { AppShell } from './components/shell/AppShell';
import { ColorSchemeToggle } from './components/shell/ColorSchemeToggle';
import { MemoryBackend } from './data/backends';
import { createDataStore, openDataStore, type DataStore } from './data/dataStore';
import {
  declineMigration,
  isMigrationDeclined,
  planMigration,
  runLocalDataMigration,
  type MigrationPlan,
} from './data/migration';
import { createRemoteStore, createSupabaseRemoteDb } from './data/remoteStore';
import { createSyncQueue } from './data/syncQueue';
import { Home } from './home/Home';
import { useRoute } from './home/useRoute';
import { AppStateProvider } from './state';

export function App() {
  return (
    <AuthProvider>
      <AppContent />
    </AuthProvider>
  );
}

const AUTH_SCREENS = {
  'sign-in': SignInScreen,
  'sign-up': SignUpScreen,
  'reset-password': PasswordResetRequestScreen,
  'update-password': PasswordUpdateScreen,
} as const;

function AppContent() {
  const route = useRoute();
  const { state, client } = useAuth();
  const [localStore, setLocalStore] = useState<DataStore | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [plan, setPlan] = useState<MigrationPlan | null>(null);
  const [migrating, setMigrating] = useState(false);
  const [migrationError, setMigrationError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    openDataStore().then(setLocalStore, (e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  }, []);

  const accountId = state.mode === 'signedIn' ? state.user.id : null;
  // Signed in: a remote-backed store with its own cache, so the guest store stays untouched until migrated.
  const remoteStore = useMemo(
    () =>
      accountId && client
        ? createRemoteStore(
            createSupabaseRemoteDb(client, accountId),
            accountId,
            createDataStore(new MemoryBackend()),
            createSyncQueue(accountId),
          )
        : null,
    [accountId, client],
  );
  const store = remoteStore ?? localStore;

  // Offer to move guest data once per sign-in, unless the user declined on this device.
  useEffect(() => {
    setPlan(null);
    if (!remoteStore || !localStore || isMigrationDeclined()) return;
    let cancelled = false;
    void planMigration(localStore).then(
      (p) => {
        if (!cancelled) setPlan(p);
      },
      () => undefined,
    );
    return () => {
      cancelled = true;
    };
  }, [remoteStore, localStore]);

  const migrate = useCallback(async () => {
    if (!plan || !remoteStore || !accountId) return;
    setMigrating(true);
    setMigrationError(null);
    const result = await runLocalDataMigration(plan, accountId, remoteStore, localStore ?? undefined);
    setMigrating(false);
    if (result.errors.length > 0) {
      setMigrationError(`${result.errors.length} item(s) could not be moved. Your local data is unchanged. Try again.`);
      return;
    }
    setPlan(null);
    setReloadKey((k) => k + 1);
  }, [plan, remoteStore, accountId, localStore]);

  const decline = useCallback(() => {
    declineMigration();
    setPlan(null);
  }, []);

  const authControls = <AuthControls />;
  const isDashboard = route !== 'account' && route !== 'sync-status';

  if (route in AUTH_SCREENS) {
    const Screen = AUTH_SCREENS[route as keyof typeof AUTH_SCREENS];
    return (
      <ProtectedRoute route={route}>
        <Screen />
      </ProtectedRoute>
    );
  }

  if (!store || (state.mode === 'restoring' && route !== 'home')) {
    // The home page does not need storage, so a storage failure must not block it.
    if (route === 'home') {
      return (
        <>
          <Home authControls={authControls} />
          <AskEcoTrack />
        </>
      );
    }
    return (
      <AppShell>
        {error ? (
          <p role="alert">Storage is unavailable: {error}</p>
        ) : (
          <p role="status">Loading your data…</p>
        )}
      </AppShell>
    );
  }

  const isAccountRoute = route === 'account' || route === 'sync-status';
  const dashboardTitle = state.mode === 'signedIn' ? 'Your footprint' : 'Footprint calculator';
  const dashboardIntro =
    state.mode === 'signedIn'
      ? 'Log what you use each day. Your total so far, projections and history update as you go.'
      : 'Pick a period, add your usage and see the carbon footprint it produces.';

  return (
    <AppStateProvider
      key={`${accountId ?? 'guest'}:${reloadKey}`}
      store={store}
      basis={accountId ? 'dailyAverage' : 'period'}
    >
      {route === 'home' ? (
        <Home headerControls={<ColorSchemeToggle />} authControls={authControls} />
      ) : (
        <AppShell
          headerControls={<ColorSchemeToggle />}
          authControls={authControls}
          {...(isDashboard
            ? { title: dashboardTitle, intro: dashboardIntro }
            : {
                title: 'Your account',
                intro: 'Your profile and sync status.',
              })}
        >
          {isAccountRoute ? (
            <ProtectedRoute route={route}>
              <AccountPage store={store} />
            </ProtectedRoute>
          ) : (
            <Dashboard store={store} />
          )}
        </AppShell>
      )}
      {/* One floating chat for the home page, the dashboard and the account page; not on the auth screens. */}
      <AskEcoTrack />
      {plan && remoteStore && (
        <MigrationPrompt
          count={plan.entries.length}
          busy={migrating}
          error={migrationError}
          onMigrate={() => void migrate()}
          onDecline={decline}
        />
      )}
    </AppStateProvider>
  );
}

