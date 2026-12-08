import { useEffect, useMemo, useState } from 'react';
import {
  aiSlugOf,
  buildUsageProfile,
  fetchAiRecommendations,
  loggedDayCount,
  profileKey,
  type ActivityEntry,
  type AiFailureReason,
  type AiRecommendation,
} from '../domain';
import type { FootprintBasis } from './deriveAppView';

export const AI_RECOMMENDATIONS_DEBOUNCE_MS = 600;

export interface AiRecommendationsState {
  /** idle: nothing emits, so there is nothing to send. */
  status: 'idle' | 'loading' | 'ready' | 'failed';
  items: AiRecommendation[];
  reason: AiFailureReason | null;
}

const IDLE: AiRecommendationsState = { status: 'idle', items: [], reason: null };
const LOADING: AiRecommendationsState = { status: 'loading', items: [], reason: null };
const DISABLED: AiRecommendationsState = { status: 'failed', items: [], reason: 'disabled' };

/** Successful answers by profile key, for the whole page session. Failures are not cached. */
const cache = new Map<string, AiRecommendation[]>();

/**
 * AI recommendations for the current usage. The per-day profile is sent 600 ms after the usage last
 * changed; answers are cached by profile, and a pending request is cancelled when the usage changes or
 * the component unmounts. Dismissed AI suggestions go to the model as avoid hints.
 */
export function useAiRecommendations(
  entries: ActivityEntry[],
  basis: FootprintBasis,
  enabled: boolean,
  dismissedIds: readonly string[],
): AiRecommendationsState {
  const divisor = basis === 'dailyAverage' ? loggedDayCount(entries) : 1;
  const profile = useMemo(() => (enabled ? buildUsageProfile(entries, divisor) : null), [enabled, entries, divisor]);
  const avoidText = dismissedIds
    .filter((id) => id.startsWith('ai-'))
    .map(aiSlugOf)
    .join('\n');
  const avoid = useMemo(() => (avoidText === '' ? [] : avoidText.split('\n')), [avoidText]);
  const key = profile ? profileKey(profile, avoid) : null;

  const [settled, setSettled] = useState<{ key: string; state: AiRecommendationsState } | null>(null);

  useEffect(() => {
    if (!profile || key === null || cache.has(key)) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void fetchAiRecommendations(profile, avoid, undefined, undefined, controller.signal).then((result) => {
        if (controller.signal.aborted) return;
        if (result.ok) {
          cache.set(key, result.items);
          setSettled({ key, state: { status: 'ready', items: result.items, reason: null } });
        } else {
          setSettled({ key, state: { status: 'failed', items: [], reason: result.reason } });
        }
      });
    }, AI_RECOMMENDATIONS_DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [key, profile, avoid]);

  return useMemo(() => {
    if (!enabled) return DISABLED;
    if (key === null) return IDLE;
    const cached = cache.get(key);
    if (cached) return { status: 'ready', items: cached, reason: null };
    if (settled?.key === key) return settled.state;
    return LOADING;
  }, [enabled, key, settled]);
}
