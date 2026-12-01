import { motion } from 'framer-motion';
import { dataTransition, useMotionPreset, useReducedMotion, useReveal } from '../../design-system/motion';
import { useAppState } from '../../state';
import type { Category } from '../../domain';
import { CategoryIcon } from '../CategoryIcon';
import { CATEGORY_META } from '../categoryMeta';
import './contributorList.css';

const TOP_COUNT = 3;

/**
 * Top three Contributors with kg CO2e and share of the total (Req 4.3). Unfiltered it lists
 * Categories; with a Category selected it lists that Category's top entries (Req 6.3).
 * Clearing the selection restores the unfiltered view (Req 6.4). Hidden while the total is 0 (Req 4.6).
 */
export function ContributorList() {
  const { footprint, filteredRanking, categoryFilter, setCategoryFilter } = useAppState();
  const reduced = useReducedMotion();
  const stagger = useReveal('stagger');
  const itemVariants = useMotionPreset('fadeUp');

  if (footprint.totalKgCo2e === 0) {
    return (
      <section className="cl" aria-labelledby="cl-title">
        <h2 id="cl-title" className="cl-title">Top contributors</h2>
        <p className="cl-empty">Add an activity to see which parts of your life contribute most.</p>
      </section>
    );
  }

  const items = (categoryFilter ? filteredRanking.topEntries : filteredRanking.categories).slice(0, TOP_COUNT);

  return (
    <section className="cl" aria-labelledby="cl-title">
      <div className="cl-header">
        <h2 id="cl-title" className="cl-title">
          Top contributors
          {categoryFilter && <span className="cl-scope"> in {CATEGORY_META[categoryFilter].label}</span>}
        </h2>
        {categoryFilter && (
          <button type="button" className="cl-clear" onClick={() => setCategoryFilter(null)}>
            Clear filter
          </button>
        )}
      </div>
      {items.length === 0 ? (
        <p className="cl-empty">No contributors in this Category.</p>
      ) : (
        <motion.ol className="cl-list" {...stagger}>
          {items.map((item, index) => {
            const category: Category | null =
              item.kind === 'category' ? (item.id as Category) : categoryFilter;
            const meta = category ? CATEGORY_META[category] : null;
            return (
              <motion.li
                key={item.id}
                className="cl-item"
                style={meta ? { ['--cl-color' as string]: meta.colorVar } : undefined}
                variants={itemVariants}
                layout={reduced ? false : 'position'}
                transition={{ layout: dataTransition(reduced) }}
              >
                <span className="cl-rank">{index + 1}</span>
                {category && (
                  <span className="cl-icon">
                    <CategoryIcon category={category} size={20} />
                  </span>
                )}
                <span className="cl-label">{item.label}</span>
                <span className="cl-value">{item.kgCo2e.toFixed(1)} kg CO2e</span>
                <span className="cl-percent">{item.percentOfTotal.toFixed(1)}%</span>
              </motion.li>
            );
          })}
        </motion.ol>
      )}
    </section>
  );
}
