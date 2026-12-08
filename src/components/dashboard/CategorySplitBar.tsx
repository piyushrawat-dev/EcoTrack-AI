import { motion } from 'framer-motion';
import { CATEGORIES, type Category } from '../../domain';
import { dataTransition, useReducedMotion } from '../../design-system/motion';
import { CategoryIcon } from '../CategoryIcon';
import { CATEGORY_META } from '../categoryMeta';
import { formatKg } from './chartData';
import './categorySplitBar.css';

export interface CategorySplitBarProps {
  /** kg CO2e per Category. */
  subtotals: Record<Category, number>;
  /** Show the legend chips (icon, label and kg). Default true. Without them the bar is a compact summary. */
  legend?: boolean;
}

/**
 * A stacked bar of the Category split with labelled legend chips (Req 4.3). The bar is decorative: the
 * chips carry the same values as text. Each layer covers the bar from the left edge to the end of its
 * Category and scales from the left, so data changes animate with transform only.
 */
export function CategorySplitBar({ subtotals, legend = true }: CategorySplitBarProps) {
  const reduced = useReducedMotion();
  const parts = CATEGORIES.filter((c) => subtotals[c] > 0).sort((a, b) => subtotals[b] - subtotals[a]);
  const total = parts.reduce((sum, c) => sum + subtotals[c], 0);
  if (!(total > 0)) return null;

  let end = 0;
  const layers = parts.map((category) => {
    end += subtotals[category] / total;
    return { category, end: Math.min(1, end) };
  });

  return (
    <div className="csb">
      <div className="csb-bar" aria-hidden="true">
        {layers.map(({ category, end: layerEnd }, i) => (
          <motion.span
            key={category}
            className="csb-seg"
            style={{ originX: 0, zIndex: layers.length - i, background: CATEGORY_META[category].colorVar }}
            initial={reduced ? false : { scaleX: 0 }}
            animate={{ scaleX: layerEnd }}
            transition={reduced ? { duration: 0 } : dataTransition(false)}
          />
        ))}
      </div>
      {legend && (
        <ul className="csb-legend">
          {parts.map((category) => (
            <li
              key={category}
              className="csb-chip"
              style={{ ['--csb-color' as string]: CATEGORY_META[category].colorVar }}
            >
              <CategoryIcon category={category} size={16} />
              <span className="csb-chip-label">{CATEGORY_META[category].label}</span>
              <span className="csb-chip-value">{formatKg(subtotals[category])} kg</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
