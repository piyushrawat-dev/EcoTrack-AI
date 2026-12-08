import {
  EMISSION_FACTOR_TABLE,
  averageDailyFootprint,
  calculateFootprint,
  generateRecommendations,
  projectAdoption,
  rankContributors,
  type ActivityEntry,
  type AdoptionProjection,
  type Category,
  type ContributorRanking,
  type Footprint,
  type Recommendation,
  type ReportingPeriod,
  toRecommendations,
  type AiFailureReason,
  type AiRecommendation,
} from '../domain';

export interface AppView {
  footprint: Footprint;
  /** Ranking over the whole footprint (unfiltered). */
  ranking: ContributorRanking;
  /** Ranking restricted to the selected Category (Req 6.3, 6.4); equals `ranking` when no filter. */
  filteredRanking: ContributorRanking;
  /** Non-dismissed recommendations for the whole footprint. */
  recommendations: Recommendation[];
  /** Recommendations restricted to the selected Category. */
  filteredRecommendations: Recommendation[];
  /** Adopted recommendations that are still present in `recommendations`. */
  adoptedIds: string[];
  /** Projection for the adopted recommendations (Req 5.9). */
  projection: AdoptionProjection;
  excludedEntryIds: string[];
}

/**
 * What the footprint describes. 'period': every entry normalized to the selected period (guest
 * calculator). 'dailyAverage': an average logged day of the signed-in usage log (reporting period 'day').
 */
export type FootprintBasis = 'period' | 'dailyAverage';

export interface DeriveInput {
  entries: ActivityEntry[];
  period: ReportingPeriod;
  categoryFilter: Category | null;
  adoptedIds: readonly string[];
  dismissedIds: readonly string[];
  /** Default 'period'. With 'dailyAverage', `period` is not used for the footprint. */
  basis?: FootprintBasis;
}

/**
 * Pure derivation of everything the Dashboard shows. It is synchronous, so the
 * Footprint is recalculated in the same render as any change (Req 3.3, 3.4).
 * Ranking, recommendations and the projection derive from the footprint of the chosen basis.
 */
export function deriveAppView(input: DeriveInput): AppView {
  const { entries, period, categoryFilter, dismissedIds } = input;
  const footprint =
    input.basis === 'dailyAverage'
      ? averageDailyFootprint(entries, EMISSION_FACTOR_TABLE)
      : calculateFootprint(entries, EMISSION_FACTOR_TABLE, period);
  const ranking = rankContributors(footprint, entries);
  const recommendations = generateRecommendations(footprint, entries, EMISSION_FACTOR_TABLE, [...dismissedIds]);

  const entryCategory = new Map(entries.map((e) => [e.id, e.category]));
  const filteredRanking: ContributorRanking = categoryFilter
    ? {
        categories: ranking.categories.filter((c) => c.id === categoryFilter),
        topEntries: ranking.topEntries.filter((c) => entryCategory.get(c.id) === categoryFilter),
      }
    : ranking;
  const filteredRecommendations = categoryFilter
    ? recommendations.filter((r) => r.category === categoryFilter)
    : recommendations;

  const present = new Set(recommendations.map((r) => r.id));
  const adoptedIds = input.adoptedIds.filter((id) => present.has(id));
  const adopted = recommendations.filter((r) => adoptedIds.includes(r.id));
  const projection = projectAdoption(footprint, adopted);

  return {
    footprint,
    ranking,
    filteredRanking,
    recommendations,
    filteredRecommendations,
    adoptedIds,
    projection,
    excludedEntryIds: footprint.excludedEntryIds,
  };
}

/** Where the shown recommendations come from. */
export type RecommendationSource = 'ai' | 'rules';

/** The AI request state that `mergeRecommendations` reads (see useAiRecommendations). */
export interface AiRecommendationsInput {
  status: 'idle' | 'loading' | 'ready' | 'failed';
  items: readonly AiRecommendation[];
  reason: AiFailureReason | null;
}

export interface MergeOptions {
  entries: ActivityEntry[];
  /** Turns the per-day AI savings into the footprint's period: 1, 7, 30 or 365 (guest), 1 (signed in). */
  scale: number;
  dismissedIds: readonly string[];
  /** The adopted ids as the user set them (not yet filtered to the shown list). */
  adoptedIds: readonly string[];
  categoryFilter: Category | null;
}

export interface MergedView extends AppView {
  recommendationSource: RecommendationSource;
  /** True while the AI request runs; the rule-based list is shown meanwhile. */
  recommendationsLoading: boolean;
  /** Why the rule-based list is shown instead of AI suggestions, or null. */
  aiFallbackReason: AiFailureReason | null;
}

/**
 * Uses the AI recommendations when at least one is not dismissed, and the rule-based list from `view`
 * otherwise. With AI items, the filtered list, the adopted ids and the projection are recomputed from them.
 */
export function mergeRecommendations(view: AppView, ai: AiRecommendationsInput, options: MergeOptions): MergedView {
  const rules = (aiFallbackReason: AiFailureReason | null, recommendationsLoading = false): MergedView => ({
    ...view,
    recommendationSource: 'rules',
    recommendationsLoading,
    aiFallbackReason,
  });
  if (ai.status === 'loading') return rules(null, true);
  if (ai.status === 'failed') return rules(ai.reason ?? 'unavailable');
  if (ai.status !== 'ready') return rules(null);

  const dismissed = new Set(options.dismissedIds);
  const kgById = new Map(view.footprint.entryResults.map((r) => [r.entryId, r.kgCo2ePrecise]));
  const recommendations = toRecommendations(ai.items, options.entries, options.scale)
    .filter((r) => !dismissed.has(r.id))
    .map((r) => {
      // The profile sent to the AI is rounded to 0.01 kg, so cap at the targeted emissions (Req 5.4).
      const targeted = r.targetEntryIds.reduce((sum, id) => sum + (kgById.get(id) ?? 0), 0);
      return r.estimatedSavingKgCo2e > targeted ? { ...r, estimatedSavingKgCo2e: targeted } : r;
    });
  if (recommendations.length === 0) return rules(null);

  const { categoryFilter } = options;
  const filteredRecommendations = categoryFilter
    ? recommendations.filter((r) => r.category === categoryFilter)
    : recommendations;
  const present = new Set(recommendations.map((r) => r.id));
  const adoptedIds = options.adoptedIds.filter((id) => present.has(id));
  const adopted = recommendations.filter((r) => adoptedIds.includes(r.id));
  return {
    ...view,
    recommendations,
    filteredRecommendations,
    adoptedIds,
    projection: projectAdoption(view.footprint, adopted),
    recommendationSource: 'ai',
    recommendationsLoading: false,
    aiFallbackReason: null,
  };
}
