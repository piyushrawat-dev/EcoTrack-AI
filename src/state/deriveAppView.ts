import {
  EMISSION_FACTOR_TABLE,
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

export interface DeriveInput {
  entries: ActivityEntry[];
  period: ReportingPeriod;
  categoryFilter: Category | null;
  adoptedIds: readonly string[];
  dismissedIds: readonly string[];
}

/**
 * Pure derivation of everything the Dashboard shows. It is synchronous, so the
 * Footprint is recalculated in the same render as any change (Req 3.3, 3.4).
 */
export function deriveAppView(input: DeriveInput): AppView {
  const { entries, period, categoryFilter, dismissedIds } = input;
  const footprint = calculateFootprint(entries, EMISSION_FACTOR_TABLE, period);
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
