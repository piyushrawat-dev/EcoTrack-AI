import { activityKeyOf } from './activityKey';
import { calculateFootprint, normalizePeriod } from './emissionCalculator';
import { EMISSION_FACTOR_TABLE } from './emissionFactors';
import type { Recommendation } from './recommendationEngine';
import { CATEGORIES, type ActivityEntry, type Category } from './types';

export const RECOMMEND_ENDPOINT = '/api/recommendations';
export const RECOMMEND_TIMEOUT_MS = 12000;
/** The server accepts at most this many activities. */
export const MAX_PROFILE_ACTIVITIES = 10;

const PROFILE_UNITS = ['kWh', 'km', 'kg', 'unit'] as const;

/** One activity of the usage profile, aggregated over every entry with that activity key. */
export interface UsageActivity {
  /** Activity key, for example `transportation.car_petrol`. */
  key: string;
  /** kg CO2e a day. */
  kgCo2e: number;
  /** Quantity a day, in `unit`. */
  amount: number;
  unit: string;
}

/**
 * The only usage data sent for AI recommendations: per-day totals by category and the top activities.
 * Entry ids, timestamps, usage dates and account details are never included.
 */
export interface UsageProfile {
  totalKgCo2e: number;
  categorySubtotals: Record<Category, number>;
  activities: UsageActivity[];
}

/** An AI recommendation as the server returns it; the saving is kg CO2e a day. */
export interface AiRecommendation {
  id: string;
  title: string;
  category: Category;
  /** The activity key it targets. */
  target: string;
  reductionShare: number;
  estimatedSavingKgCo2e: number;
  explanation: string;
}

export type AiFailureReason =
  | 'not_configured'
  | 'unavailable'
  | 'invalid_output'
  | 'rate_limited'
  | 'offline'
  | 'timeout'
  | 'disabled';

export type AiRecommendationsResult =
  | { ok: true; items: AiRecommendation[] }
  | { ok: false; reason: AiFailureReason };

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * The per-day usage profile of `entries`, every value divided by `divisor` (the number of logged days for
 * the signed-in daily average, 1 for the guest calculator). Activities are grouped by activity key, sorted
 * by kg CO2e, and capped at 10. Returns null when nothing emits.
 */
export function buildUsageProfile(entries: ActivityEntry[], divisor = 1): UsageProfile | null {
  const d = divisor > 0 ? divisor : 1;
  const footprint = calculateFootprint(entries, EMISSION_FACTOR_TABLE, 'day');
  const kgById = new Map<string, number>();
  for (const r of footprint.entryResults) {
    if (!r.excluded && r.kgCo2ePrecise > 0) kgById.set(r.entryId, r.kgCo2ePrecise);
  }
  const factorUnit = new Map(EMISSION_FACTOR_TABLE.factors.map((f) => [f.matchKey, f.unit]));

  const subtotals: Record<Category, number> = { electricity: 0, transportation: 0, products: 0, waste: 0 };
  let total = 0;
  const byKey = new Map<string, { kg: number; amount: number; unit: string }>();
  for (const entry of entries) {
    const kg = kgById.get(entry.id);
    if (kg === undefined) continue;
    subtotals[entry.category] += kg;
    total += kg;
    const key = activityKeyOf(entry);
    const amount = normalizePeriod(entry.quantity, entry.reportingPeriod, 'day');
    const group = byKey.get(key);
    if (group) {
      group.kg += kg;
      group.amount += amount;
    } else {
      const unit = (PROFILE_UNITS as readonly string[]).includes(entry.unit) ? entry.unit : (factorUnit.get(key) ?? entry.unit);
      byKey.set(key, { kg, amount, unit });
    }
  }

  const activities = [...byKey]
    .map(([key, g]) => ({ key, kgCo2e: round2(g.kg / d), amount: round2(g.amount / d), unit: g.unit }))
    .filter((a) => a.kgCo2e > 0)
    .sort((a, b) => b.kgCo2e - a.kgCo2e || a.key.localeCompare(b.key))
    .slice(0, MAX_PROFILE_ACTIVITIES);
  if (activities.length === 0) return null;

  const categorySubtotals = {} as Record<Category, number>;
  for (const c of CATEGORIES) categorySubtotals[c] = round2(subtotals[c] / d);
  return { totalKgCo2e: round2(total / d), categorySubtotals, activities };
}

/** A stable cache key for a profile and avoid list (the values are already rounded). */
export function profileKey(profile: UsageProfile, avoid: readonly string[]): string {
  return JSON.stringify([
    profile.totalKgCo2e,
    CATEGORIES.map((c) => profile.categorySubtotals[c]),
    profile.activities.map((a) => [a.key, a.kgCo2e, a.amount, a.unit]),
    [...avoid].sort(),
  ]);
}

/** The slug part of an AI recommendation id (`ai-<category>-<slug>`), sent back as an avoid hint. */
export function aiSlugOf(id: string): string {
  return id.replace(/^ai-[a-z]+-/, '');
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isText = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '';

/** Checks a 200 body and rebuilds its items from known fields. Null when anything is off. */
function parseBody(body: unknown, profile: UsageProfile): AiRecommendation[] | null {
  if (!isObj(body) || !Array.isArray(body.recommendations) || body.recommendations.length === 0) return null;
  const kgByKey = new Map(profile.activities.map((a) => [a.key, a.kgCo2e]));
  const items: AiRecommendation[] = [];
  for (const raw of body.recommendations) {
    if (!isObj(raw)) return null;
    const { id, title, category, target, reductionShare, estimatedSavingKgCo2e, explanation } = raw;
    if (!isText(id) || !id.startsWith('ai-') || !isText(title) || !isText(explanation)) return null;
    if (!CATEGORIES.includes(category as Category) || typeof target !== 'string') return null;
    const targetKg = kgByKey.get(target);
    if (targetKg === undefined || !isNum(reductionShare) || !isNum(estimatedSavingKgCo2e)) return null;
    // A saving can never exceed the emissions it targets.
    if (estimatedSavingKgCo2e < 0 || estimatedSavingKgCo2e > targetKg + 1e-9) return null;
    items.push({
      id,
      title: title.trim(),
      category: category as Category,
      target,
      reductionShare,
      estimatedSavingKgCo2e,
      explanation: explanation.trim(),
    });
  }
  return items;
}

/**
 * Asks the server for AI recommendations for a usage profile. Never throws: every failure resolves to a
 * typed reason so the caller can fall back to the rule-based engine. `signal` lets the caller cancel.
 */
export async function fetchAiRecommendations(
  profile: UsageProfile,
  avoid: readonly string[],
  fetchImpl: typeof fetch = fetch,
  timeoutMs: number = RECOMMEND_TIMEOUT_MS,
  signal?: AbortSignal,
): Promise<AiRecommendationsResult> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return { ok: false, reason: 'offline' };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onAbort = () => controller.abort();
  signal?.addEventListener('abort', onAbort);
  if (signal?.aborted) controller.abort();
  try {
    const res = await fetchImpl(RECOMMEND_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(avoid.length > 0 ? { profile, avoid: [...avoid] } : { profile }),
      signal: controller.signal,
    });
    if (res.status === 503) return { ok: false, reason: 'not_configured' };
    if (res.status === 429) return { ok: false, reason: 'rate_limited' };
    if (!res.ok) return { ok: false, reason: 'unavailable' };
    let body: unknown;
    try {
      body = await res.json();
    } catch {
      return { ok: false, reason: controller.signal.aborted ? 'timeout' : 'invalid_output' };
    }
    const items = parseBody(body, profile);
    return items ? { ok: true, items } : { ok: false, reason: 'invalid_output' };
  } catch {
    return { ok: false, reason: controller.signal.aborted ? 'timeout' : 'unavailable' };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

/**
 * Maps AI items to the app's Recommendation shape. `scale` turns the per-day saving into the footprint's
 * period (1 for a day, 7, 30 or 365 for the guest week, month or year).
 */
export function toRecommendations(
  items: readonly AiRecommendation[],
  entries: readonly ActivityEntry[],
  scale: number,
): Recommendation[] {
  return items.map((item) => ({
    id: item.id,
    title: item.title,
    explanation: item.explanation,
    category: item.category,
    estimatedSavingKgCo2e: item.estimatedSavingKgCo2e * scale,
    targetEntryIds: entries.filter((e) => activityKeyOf(e) === item.target).map((e) => e.id),
    dismissed: false,
  }));
}
