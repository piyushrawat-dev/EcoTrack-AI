import { motion } from 'framer-motion';
import { useId, useState } from 'react';
import type { AiFailureReason } from '../../domain';
import { useMotionPreset, useReveal } from '../../design-system/motion';
import { useAppState } from '../../state';
import { CategoryIcon } from '../CategoryIcon';
import { CATEGORY_META } from '../categoryMeta';
import { CheckIcon, SparkleIcon } from '../icons';
import { focusEntryForm } from './focusEntryForm';
import './recommendationList.css';

const VISIBLE = 3;
const fmt = (n: number) =>
  (Math.round(n * 10) / 10).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** Variant passed by the dashboard: 'period' (guest) or 'daily' (signed in). */
export type RecommendationListVariant = 'period' | 'daily';

/** Why standard suggestions are shown (plan 4.6). */
const FALLBACK_NOTICE: Record<AiFailureReason, string> = {
  not_configured: "AI suggestions aren't set up on this server, so these are standard suggestions.",
  unavailable: 'AI suggestions are unavailable right now, so these are standard suggestions.',
  invalid_output: 'AI suggestions are unavailable right now, so these are standard suggestions.',
  timeout: 'AI suggestions are unavailable right now, so these are standard suggestions.',
  rate_limited: 'AI suggestions are paused for a minute, so these are standard suggestions.',
  offline: "You're offline, so these are standard suggestions.",
  disabled: 'AI suggestions are turned off, so these are standard suggestions.',
};

export interface RecommendationListProps {
  /**
   * 'period' (guest calculator) or 'daily' (signed-in log). Both render the same list from app
   * state; the prop is accepted so callers can pass context without changing the component API.
   */
  variant?: RecommendationListVariant;
}

/**
 * The "AI recommendations" section: shown after the usage entry flow. Before any usage exists it
 * holds a short prompt to add usage instead of cards. Recommendation cards with adopt/dismiss actions and the projected footprint and reduction
 * after adoption (Req 5.3, 5.9, 5.10, 6.1, 6.3). The list comes from app state: AI suggestions
 * when they are available, else the rule-based ones with a notice saying why.
 */
export function RecommendationList({ variant = 'period' }: RecommendationListProps = {}) {
  const {
    entries,
    filteredRecommendations,
    adoptedIds,
    projection,
    footprint,
    recommendationSource,
    recommendationsLoading,
    aiFallbackReason,
    toggleAdopted,
    dismissRecommendation,
    categoryFilter,
  } = useAppState();
  const listId = useId();
  const headingId = useId();
  const [expanded, setExpanded] = useState(false);
  const stagger = useReveal('stagger');
  const itemVariants = useMotionPreset('fadeUp');

  const adopted = new Set(adoptedIds);
  const hasAdopted = adoptedIds.length > 0;
  const visible = expanded ? filteredRecommendations : filteredRecommendations.slice(0, VISIBLE);
  const hiddenCount = filteredRecommendations.length - VISIBLE;

  if (entries.length === 0) {
    return (
      <section className="rl rl--no-usage dash-card" aria-labelledby={headingId}>
        <h2 id={headingId} className="rl-title">
          AI recommendations
        </h2>
        <p className="rl-empty">Add your usage above and EcoTrack will suggest ways to cut it, based on what you enter.</p>
        <button type="button" className="dash-button" onClick={focusEntryForm}>
          Add usage
        </button>
      </section>
    );
  }

  return (
    <section className="rl dash-card" aria-labelledby={headingId}>
      <h2 id={headingId} className="rl-title">
        AI recommendations
      </h2>

      {variant === 'period' && categoryFilter && (
        <p className="rl-filter">Showing {CATEGORY_META[categoryFilter].label} only.</p>
      )}
      <p className="rl-projection" role="status" aria-live="polite">
        {hasAdopted ? (
          <>
            After adopting {adoptedIds.length} {adoptedIds.length === 1 ? 'action' : 'actions'}:{' '}
            <strong>{fmt(projection.projectedKgCo2e)} kg CO2e</strong> (down{' '}
            <strong>{fmt(projection.savingKgCo2e)} kg</strong>, {fmt(projection.reductionPercent)}% lower)
          </>
        ) : (
          <>Adopt an action to see your projected footprint.</>
        )}
      </p>

      {recommendationsLoading ? (
        <div className="rl-loading" role="status">
          <p className="rl-source">Getting suggestions from the AI...</p>
          <ul className="rl-list" aria-hidden="true">
            {[0, 1, 2].map((i) => (
              <li key={i} className="rl-card rl-skeleton">
                <span className="rl-skeleton-line rl-skeleton-line--short" />
                <span className="rl-skeleton-line" />
                <span className="rl-skeleton-line" />
              </li>
            ))}
          </ul>
        </div>
      ) : filteredRecommendations.length === 0 ? (
        <p className="rl-empty">No ways to cut yet. Add usage that produces CO2e to get suggestions.</p>
      ) : (
        <>
          <p className="rl-source">
            {recommendationSource === 'ai' && <SparkleIcon size={16} weight="fill" aria-hidden="true" focusable="false" />}
            {recommendationSource === 'ai' ? 'Suggested by AI from your usage' : 'Standard suggestions from your usage'}
          </p>
          {recommendationSource === 'rules' && aiFallbackReason && (
            <p className="rl-notice">{FALLBACK_NOTICE[aiFallbackReason]}</p>
          )}
        </>
      )}
      {!recommendationsLoading && filteredRecommendations.length > 0 && (
        <motion.ul className="rl-list" id={listId} {...stagger}>
          {visible.map((rec, index) => {
            const meta = CATEGORY_META[rec.category];
            const isAdopted = adopted.has(rec.id);
            return (
              <motion.li
                key={rec.id}
                className={`rl-card${index === 0 ? ' rl-card--lead' : ''}${isAdopted ? ' rl-card--adopted' : ''}`}
                style={{ ['--rl-cat' as string]: meta.colorVar }}
                variants={itemVariants}
              >
                <div className="rl-cat">
                  <CategoryIcon category={rec.category} size={20} />
                  <span>{meta.label}</span>
                  {isAdopted && <span className="rl-badge">Adopted</span>}
                </div>
                <h3 className="rl-card-title">{rec.title}</h3>
                <p className="rl-text">{rec.explanation}</p>
                <p className="rl-saving">
                  Saves about <strong>{fmt(rec.estimatedSavingKgCo2e)} kg CO2e</strong>{' '}
                  {variant === 'daily' ? 'a day' : `per ${footprint.reportingPeriod}`}
                </p>
                {variant === 'daily' && (
                  <p className="rl-year">About {Math.round(rec.estimatedSavingKgCo2e * 365).toLocaleString('en-US')} kg a year</p>
                )}
                <div className="rl-actions">
                  <button
                    type="button"
                    className="rl-button rl-button--primary"
                    aria-pressed={isAdopted}
                    onClick={() => toggleAdopted(rec.id)}
                  >
                    {isAdopted && <CheckIcon size={18} weight="bold" aria-hidden="true" focusable="false" />}
                    {isAdopted ? 'Adopted' : 'Adopt'}
                    <span className="rl-sr"> {rec.title}</span>
                  </button>
                  <button type="button" className="rl-button" onClick={() => dismissRecommendation(rec.id)}>
                    Dismiss<span className="rl-sr"> {rec.title}</span>
                  </button>
                </div>
              </motion.li>
            );
          })}
        </motion.ul>
      )}
      {!recommendationsLoading && hiddenCount > 0 && (
        <button type="button" className="rl-more" aria-expanded={expanded} aria-controls={listId} onClick={() => setExpanded((v) => !v)}>
          {expanded ? 'Show fewer' : `Show ${hiddenCount} more`}
        </button>
      )}
    </section>
  );
}
