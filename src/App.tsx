import { useEffect, useState } from 'react';
import { Dashboard } from './components/dashboard/Dashboard';
import { AppShell } from './components/shell/AppShell';
import { ColorSchemeToggle } from './components/shell/ColorSchemeToggle';
import { openDataStore, type DataStore } from './data/dataStore';
import { AppStateProvider } from './state';

export function App() {
  const [store, setStore] = useState<DataStore | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    openDataStore().then(setStore, (e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  }, []);

  if (!store) {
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

  return (
    <AppStateProvider store={store}>
      <AppShell headerControls={<ColorSchemeToggle />}>
        <Dashboard store={store} />
      </AppShell>
    </AppStateProvider>
  );
}
