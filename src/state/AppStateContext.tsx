import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { DEFAULT_SETTINGS, type DataStore, type UserSettings } from '../data/dataStore';
import { normalizePeriod, type ActivityEntry, type AiFailureReason, type Category, type ReportingPeriod } from '../domain';
import { applyColorScheme } from '../design-system/tokens';
import {
  deriveAppView,
  mergeRecommendations,
  type AppView,
  type FootprintBasis,
  type RecommendationSource,
} from './deriveAppView';
import { useAiRecommendations } from './useAiRecommendations';

export type ColorSchemeSetting = UserSettings['colorScheme'];

export interface AppState extends AppView {
  /** 'ai' when the shown recommendations come from the AI, else 'rules' (the rule-based engine). */
  recommendationSource: RecommendationSource;
  /** True while AI recommendations are being fetched; the rule-based list stays in `recommendations`. */
  recommendationsLoading: boolean;
  /** Why the rule-based list is shown instead of AI suggestions, or null. */
  aiFallbackReason: AiFailureReason | null;
  entries: ActivityEntry[];
  settings: UserSettings;
  period: ReportingPeriod;
  categoryFilter: Category | null;
  colorScheme: ColorSchemeSetting;
  /** Number of stored records skipped as invalid on load (Req 7.7). */
  skippedCount: number;
  loading: boolean;
  /** Message of the last load/persist failure, or null. */
  error: string | null;
  /** Reload entries and settings; use as the retry action (Req 6.9). */
  retry: () => Promise<void>;
  setPeriod: (period: ReportingPeriod) => void;
  /** Pass null (or the current Category) to clear the filter. */
  setCategoryFilter: (category: Category | null) => void;
  setColorScheme: (scheme: ColorSchemeSetting) => void;
  toggleAdopted: (recommendationId: string) => void;
  dismissRecommendation: (recommendationId: string) => void;
  /** Persist an entry and recalculate immediately. */
  saveEntry: (entry: ActivityEntry) => Promise<void>;
  deleteEntry: (id: string) => Promise<void>;
  /** "Remove my usage data": removes every entry (Req 7.2). Settings, including dismissed ids, stay. */
  clearEntries: () => Promise<void>;
}

const AppStateContext = createContext<AppState | null>(null);

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export interface AppStateProviderProps {
  store: DataStore;
  children: ReactNode;
  /** What the footprint describes: 'period' (guest, default) or 'dailyAverage' (signed-in usage log). */
  basis?: FootprintBasis;
}

export function AppStateProvider({ store, children, basis = 'period' }: AppStateProviderProps) {
  const [entries, setEntries] = useState<ActivityEntry[]>([]);
  const [settings, setSettings] = useState<UserSettings>(DEFAULT_SETTINGS);
  const [skippedCount, setSkippedCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [categoryFilter, setFilter] = useState<Category | null>(null);
  const [adoptedIds, setAdoptedIds] = useState<string[]>([]);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [loaded, loadedSettings] = await Promise.all([store.loadEntries(), store.getSettings()]);
      setEntries(loaded.entries);
      setSkippedCount(loaded.skipped);
      setSettings(loadedSettings);
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setLoading(false);
    }
  }, [store]);

  useEffect(() => {
    void load();
  }, [load]);

  // Apply (and thereby restore) the persisted color scheme (Req 13.7).
  useEffect(() => {
    applyColorScheme(settings.colorScheme);
  }, [settings.colorScheme]);

  const updateSettings = useCallback(
    (patch: Partial<UserSettings>) => {
      const next = { ...settingsRef.current, ...patch };
      settingsRef.current = next;
      setSettings(next);
      store.saveSettings(next).catch((e: unknown) => setError(messageOf(e)));
    },
    [store],
  );

  const view = useMemo(
    () =>
      deriveAppView({
        entries,
        period: settings.reportingPeriod,
        categoryFilter,
        adoptedIds,
        dismissedIds: settings.dismissedRecommendationIds,
        basis,
      }),
    [entries, settings.reportingPeriod, settings.dismissedRecommendationIds, categoryFilter, adoptedIds, basis],
  );

  const ai = useAiRecommendations(
    entries,
    basis,
    settings.aiExplanationsEnabled,
    settings.dismissedRecommendationIds,
  );
  // AI savings are per day: the guest calculator scales them to its period; the daily log keeps a day.
  const scale = basis === 'dailyAverage' ? 1 : normalizePeriod(1, 'day', settings.reportingPeriod);
  const merged = useMemo(
    () =>
      mergeRecommendations(view, ai, {
        entries,
        scale,
        dismissedIds: settings.dismissedRecommendationIds,
        adoptedIds,
        categoryFilter,
      }),
    [view, ai, entries, scale, settings.dismissedRecommendationIds, adoptedIds, categoryFilter],
  );

  const saveEntry = useCallback(
    async (entry: ActivityEntry) => {
      await store.saveEntry(entry);
      setEntries((prev) =>
        prev.some((e) => e.id === entry.id) ? prev.map((e) => (e.id === entry.id ? entry : e)) : [...prev, entry],
      );
    },
    [store],
  );

  const deleteEntry = useCallback(
    async (id: string) => {
      await store.deleteEntry(id);
      setEntries((prev) => prev.filter((e) => e.id !== id));
    },
    [store],
  );

  const clearEntries = useCallback(async () => {
    await store.clearEntries();
    setEntries([]);
    setAdoptedIds([]);
  }, [store]);

  const value = useMemo<AppState>(
    () => ({
      ...merged,
      entries,
      settings,
      period: settings.reportingPeriod,
      categoryFilter,
      colorScheme: settings.colorScheme,
      skippedCount,
      loading,
      error,
      retry: load,
      setPeriod: (reportingPeriod) => updateSettings({ reportingPeriod }),
      setCategoryFilter: setFilter,
      setColorScheme: (colorScheme) => updateSettings({ colorScheme }),
      toggleAdopted: (id) =>
        setAdoptedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id])),
      dismissRecommendation: (id) => {
        const current = settingsRef.current.dismissedRecommendationIds;
        if (!current.includes(id)) updateSettings({ dismissedRecommendationIds: [...current, id] });
        setAdoptedIds((prev) => prev.filter((x) => x !== id));
      },
      saveEntry,
      deleteEntry,
      clearEntries,
    }),
    [merged, entries, settings, categoryFilter, skippedCount, loading, error, load, updateSettings, saveEntry, deleteEntry, clearEntries],
  );

  return <AppStateContext.Provider value={value}>{children}</AppStateContext.Provider>;
}

/** Like useAppState, but returns null outside an AppStateProvider (e.g. sign-in screens). */
export function useOptionalAppState(): AppState | null {
  return useContext(AppStateContext);
}

export function useAppState(): AppState {
  const ctx = useContext(AppStateContext);
  if (!ctx) throw new Error('useAppState must be used within an AppStateProvider');
  return ctx;
}
