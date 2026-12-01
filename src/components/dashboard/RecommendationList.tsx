import { useEffect, useState } from 'react';
import { explainRecommendation } from '../../domain';
import { motion } from 'framer-motion';
import { useMotionPreset, useReveal } from '../../design-system/motion';
import { useAppState } from '../../state';
import { CategoryIcon } from '../CategoryIcon';
import { CATEGORY_META } from '../categoryMeta';
import './recommendationList.css';

const fmt = (n: number) => (Math.round(n * 10) / 10).toFixed(1);

/**
 * Recommendation cards with adopt/dismiss actions and the projected footprint and reduction
 * after adoption (Req 5.3, 5.9, 5.10, 6.1, 6.3). AI explanations are optional and never block
 * rendering: rule-based text shows immediately and is swapped when AI text arrives.
 */
export function RecommendationList() {
  const {
    filteredRecommendations,
    adoptedIds,
    projection,
    footprint,
    settings,
    toggleAdopted,
    dismissRecommendation,
  } = useAppState();
  const stagger = useReveal('stagger');
  const itemVariants = useMotionPreset('fadeUp');
  const [aiText, setAiText] = useState<Record<string, string>>({});
  const aiEnabled = settings.aiExplanationsEnabled;
  const totals = footprint.categorySubtotals;

  useEffect(() => {
    if (!aiEnabled) return;
    let cancelled = false;
    for (const rec of filteredRecommendations) {
      if (aiText[rec.id] !== undefined) continue;
      void explainRecommendation(
        {
          title: rec.title,
          category: rec.category,
          estimatedSavingKgCo2e: rec.estimatedSavingKgCo2e,
          explanation: rec.explanation,
        },
        totals,
      ).then((res) => {
        if (cancelled || res.source !== 'ai') return;
        setAiText((prev) => (prev[rec.id] === undefined ? { ...prev, [rec.id]: res.explanation } : prev));
      });
    }
    return () => {
      cancelled = true;
    };
    // aiText intentionally omitted: it only gates duplicate requests.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aiEnabled, filteredRecommendations, totals]);

  const adopted = new Set(adoptedIds);
  const hasAdopted = adoptedIds.length > 0;

  return (
    <section className="rl" aria-labelledby="rl-heading">
      <h2 id="rl-heading" className="rl-title">
        Recommendations
      </h2>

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

      {filteredRecommendations.length === 0 ? (
        <p className="rl-empty">No recommendations to show.</p>
      ) : (
        <motion.ul className="rl-list" {...stagger}>
          {filteredRecommendations.map((rec) => {
            const meta = CATEGORY_META[rec.category];
            const isAdopted = adopted.has(rec.id);
            const text = aiEnabled && aiText[rec.id] ? aiText[rec.id] : rec.explanation;
            return (
              <motion.li
                key={rec.id}
                className={`rl-card${isAdopted ? ' rl-card--adopted' : ''}`}
                style={{ ['--rl-cat' as string]: meta.colorVar }}
                variants={itemVariants}
              >
                <div className="rl-cat">
                  <CategoryIcon category={rec.category} size={20} />
                  <span>{meta.label}</span>
                  {isAdopted && <span className="rl-badge">Adopted</span>}
                </div>
                <h3 className="rl-card-title">{rec.title}</h3>
                <p className="rl-text">{text}</p>
                <p className="rl-saving">
                  Saves about <strong>{fmt(rec.estimatedSavingKgCo2e)} kg CO2e</strong> per{' '}
                  {footprint.reportingPeriod}
                </p>
                <div className="rl-actions">
                  <button
                    type="button"
                    className="rl-button rl-button--primary"
                    aria-pressed={isAdopted}
                    onClick={() => toggleAdopted(rec.id)}
                  >
                    {isAdopted ? 'Adopted (undo)' : 'Adopt'}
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
    </section>
  );
}
