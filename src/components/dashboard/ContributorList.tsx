import { useId, useMemo } from 'react';
import { motion } from 'framer-motion';
import { dataTransition, useMotionPreset, useReducedMotion, useReveal } from '../../design-system/motion';
import { useAppState } from '../../state';
import type { Category } from '../../domain';
import { CategoryIcon } from '../CategoryIcon';
import { CATEGORY_META } from '../categoryMeta';
import { describeEntry } from '../entrySummary';
import { formatKg } from './chartData';
import './contributorList.css';

const TOP_COUNT = 3;

/** One ranked source: an activity with its kg CO2e and share of the total. */
export interface SourceItem {
  id: string;
  category: Category;
  title: string;
  detail?: string;
  kgCo2e: number;
  /** Share of the whole footprint, 0 to 100. */
  percent: number;
}

/**
 * Ranked rows (rank and icon, name and detail, kg over percent) with a thin share bar. Rows move to
 * their new rank with a layout animation when the data changes.
 */
export function SourceList({ items, label }: { items: SourceItem[]; label: string }) {
  const reduced = useReducedMotion();
  const stagger = useReveal('stagger');
  const itemVariants = useMotionPreset('fadeUp');
  return (
    <motion.ol className="cl-list" aria-label={label} {...stagger}>
      {items.map((item, index) => (
        <motion.li
          key={item.id}
          className="cl-item"
          style={{ ['--cl-color' as string]: CATEGORY_META[item.category].colorVar }}
          variants={itemVariants}
          layout={reduced ? false : 'position'}
          transition={{ layout: dataTransition(reduced) }}
        >
          <span className="cl-lead">
            <span className="cl-rank">{index + 1}</span>
            <span className="cl-icon">
              <CategoryIcon category={item.category} size={18} />
            </span>
          </span>
          <span className="cl-text">
            <span className="cl-label">{item.title}</span>
            {item.detail && <span className="cl-detail">{item.detail}</span>}
          </span>
          <span className="cl-figures">
            <span className="cl-value">
              {formatKg(item.kgCo2e)} kg<span className="sr-only"> CO2e</span>
            </span>
            <span className="cl-percent">{item.percent.toFixed(1)}%</span>
          </span>
          <span className="cl-share" aria-hidden="true">
            <motion.span
              className="cl-share-bar"
              style={{ originX: 0 }}
              initial={false}
              animate={{ scaleX: Math.min(1, Math.max(0, item.percent / 100)) }}
              transition={reduced ? { duration: 0 } : dataTransition(false)}
            />
          </span>
        </motion.li>
      ))}
    </motion.ol>
  );
}

/**
 * "Top sources" of the guest calculator (Req 4.3): the three activities with the most kg CO2e, named
 * as in the form. With a Category selected it lists that Category's activities (Req 6.3); "Clear
 * filter" restores the full list (Req 6.4). Activities with 0 kg are left out.
 */
export function ContributorList() {
  const { footprint, entries, filteredRanking, categoryFilter, setCategoryFilter } = useAppState();
  const titleId = useId();
  const byId = useMemo(() => new Map(entries.map((e) => [e.id, e])), [entries]);

  const items: SourceItem[] = filteredRanking.topEntries
    .filter((c) => c.kgCo2e > 0)
    .slice(0, TOP_COUNT)
    .flatMap((c) => {
      const entry = byId.get(c.id);
      if (!entry) return [];
      const { title, detail } = describeEntry(entry);
      return [{ id: c.id, category: entry.category, title, detail, kgCo2e: c.kgCo2e, percent: c.percentOfTotal }];
    });

  return (
    <section className="cl" aria-labelledby={titleId}>
      <div className="cl-header">
        <h3 id={titleId} className="cl-title">
          Top sources
          {categoryFilter && <span className="cl-scope"> in {CATEGORY_META[categoryFilter].label}</span>}
        </h3>
        {categoryFilter && (
          <button type="button" className="cl-clear" onClick={() => setCategoryFilter(null)}>
            Clear filter
          </button>
        )}
      </div>
      {footprint.totalKgCo2e === 0 ? (
        <p className="cl-empty">None of your activities produce CO2e yet.</p>
      ) : items.length === 0 ? (
        <p className="cl-empty">No sources in this category.</p>
      ) : (
        <SourceList items={items} label="Top sources" />
      )}
    </section>
  );
}
