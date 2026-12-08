import { useEffect, useMemo, useRef, useState } from 'react';
import { animate, motion, useMotionValue } from 'framer-motion';
import {
  dataTransition,
  feedbackTransition,
  useMotionPreset,
  useReducedMotion,
  useReveal,
} from '../../design-system/motion';
import { useAppState } from '../../state';
import type { Category } from '../../domain';
import { CategoryIcon } from '../CategoryIcon';
import { CATEGORY_META } from '../categoryMeta';
import { buildCategoryBreakdown, categoryBreakdownTable, formatKg, formatPercent } from './chartData';
import { TextAlternativeTable } from './TextAlternativeTable';
import './charts.css';

const SIZE = 200;
const CENTER = SIZE / 2;
const RADIUS = 70;
const STROKE = 24;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
const GAP = 3;

interface SegmentProps {
  startAngle: number;
  dimmed: boolean;
  stroke: string;
  strokeWidth: number;
  dash: string;
  offset: number;
  pressed: boolean;
  label: string;
  onSelect: () => void;
  onKeyDown: (e: React.KeyboardEvent) => void;
  onActive: () => void;
  onInactive: () => void;
}

/**
 * One donut segment. When its position changes it rotates from the previous angle and fades in
 * (transform and opacity only, <= 600 ms, Req 11.2, 11.5); under reduced motion it only fades for
 * 150 ms (Req 11.7). Hover and focus scale it within 100 ms (Req 11.4).
 */
function Segment(props: SegmentProps) {
  const reduced = useReducedMotion();
  const rotate = useMotionValue(0);
  const opacity = useMotionValue(0);
  const prevAngle = useRef<number | null>(null);

  useEffect(() => {
    const from = prevAngle.current;
    prevAngle.current = props.startAngle;
    if (from !== null && from === props.startAngle) return;
    rotate.set(from === null || reduced ? 0 : from - props.startAngle);
    opacity.set(from === null ? 0 : 0.5);
    const transition = dataTransition(reduced);
    const controls = [animate(rotate, 0, transition), animate(opacity, 1, transition)];
    return () => controls.forEach((c) => c.stop());
  }, [props.startAngle, reduced, rotate, opacity]);

  return (
    <motion.g style={{ rotate, opacity }}>
    <motion.circle
      className="cbc-seg"
      data-dimmed={props.dimmed}
      cx={CENTER}
      cy={CENTER}
      r={RADIUS}
      fill="none"
      stroke={props.stroke}
      strokeWidth={props.strokeWidth}
      strokeDasharray={props.dash}
      strokeDashoffset={props.offset}
      role="button"
      tabIndex={0}
      aria-pressed={props.pressed}
      aria-label={props.label}
      whileHover={reduced ? undefined : { scale: 1.03 }}
      whileFocus={reduced ? undefined : { scale: 1.03 }}
      transition={feedbackTransition}
      onClick={props.onSelect}
      onKeyDown={props.onKeyDown}
      onMouseEnter={props.onActive}
      onMouseLeave={props.onInactive}
      onFocus={props.onActive}
      onBlur={props.onInactive}
    />
    </motion.g>
  );
}

/**
 * Custom SVG donut of the Category breakdown (Req 6.1, 9.6). Segments and legend rows show a
 * tooltip on hover and focus (Req 6.2) and toggle the Category filter (Req 6.3, 6.4). Category
 * is conveyed by icon and text as well as color (Req 12.6).
 */
export function CategoryBreakdownChart() {
  const { footprint, categoryFilter, setCategoryFilter } = useAppState();
  const stagger = useReveal('stagger');
  const itemVariants = useMotionPreset('fadeUp');
  const [active, setActive] = useState<Category | null>(null);
  const points = useMemo(() => buildCategoryBreakdown(footprint), [footprint]);
  const table = useMemo(() => categoryBreakdownTable(points), [points]);
  const hasData = footprint.totalKgCo2e > 0;
  const shown = points.find((p) => p.category === active) ?? null;

  const toggle = (category: Category) => setCategoryFilter(categoryFilter === category ? null : category);

  let offset = 0;
  const segments = hasData
    ? points
        .filter((p) => p.kgCo2e > 0)
        .map((p) => {
          const fraction = p.kgCo2e / footprint.totalKgCo2e;
          const length = fraction * CIRCUMFERENCE;
          const visible = Math.max(length - (points.filter((q) => q.kgCo2e > 0).length > 1 ? GAP : 0), 1);
          const start = offset;
          offset += length;
          return { p, visible, start };
        })
    : [];

  const describe = (p: (typeof points)[number]) =>
    `${p.label}: ${formatKg(p.kgCo2e)} kg CO2e, ${formatPercent(p.percent)} of total`;

  const handleKey = (e: React.KeyboardEvent, category: Category) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      toggle(category);
    }
  };

  return (
    <section className="chart" aria-labelledby="cbc-title">
      <div className="chart-header">
        <h3 id="cbc-title" className="chart-title">
          By category
        </h3>
        {categoryFilter && (
          <button type="button" className="chart-clear" onClick={() => setCategoryFilter(null)}>
            Clear filter
          </button>
        )}
      </div>

      <div className="chart-plot cbc-plot">
        <svg
          className="chart-svg cbc-svg"
          viewBox={`0 0 ${SIZE} ${SIZE}`}
          role="group"
          aria-label="Donut chart of kg CO2e by Category. Select a segment to filter."
        >
          <circle
            cx={CENTER}
            cy={CENTER}
            r={RADIUS}
            fill="none"
            stroke="var(--color-surface-raised)"
            strokeWidth={STROKE}
          />
          <g transform={`rotate(-90 ${CENTER} ${CENTER})`}>
            {segments.map(({ p, visible, start }) => {
              const dimmed = categoryFilter !== null && categoryFilter !== p.category;
              return (
                <Segment
                  key={p.category}
                  startAngle={(start / CIRCUMFERENCE) * 360}
                  dimmed={dimmed}
                  stroke={CATEGORY_META[p.category].colorVar}
                  strokeWidth={categoryFilter === p.category ? STROKE + 8 : STROKE}
                  dash={`${visible} ${CIRCUMFERENCE - visible}`}
                  offset={-start}
                  pressed={categoryFilter === p.category}
                  label={describe(p)}
                  onSelect={() => toggle(p.category)}
                  onKeyDown={(e) => handleKey(e, p.category)}
                  onActive={() => setActive(p.category)}
                  onInactive={() => setActive(null)}
                />
              );
            })}
          </g>
          <text x={CENTER} y={CENTER - 2} textAnchor="middle" className="cbc-total">
            {formatKg(footprint.totalKgCo2e)}
          </text>
          <text x={CENTER} y={CENTER + 16} textAnchor="middle" className="cbc-unit">
            kg CO2e
          </text>
        </svg>

        {/* Floats over the top of the plot while a segment or legend row is hovered or focused. */}
        <div className="chart-tooltip" aria-hidden="true">
          {shown && (
            <div className="chart-tooltip-body" key={shown.category}>
              <strong>{shown.label}</strong>
              <span>
                {formatKg(shown.kgCo2e)} kg CO2e · {formatPercent(shown.percent)}
              </span>
            </div>
          )}
        </div>
      </div>

      {!hasData && <p className="chart-empty">No emissions yet. Add an activity to see the breakdown.</p>}

      <motion.ul className="cbc-legend" {...stagger}>
        {points.map((p) => {
          const selected = categoryFilter === p.category;
          return (
            <motion.li key={p.category} variants={itemVariants}>
              <button
                type="button"
                className="cbc-legend-item"
                style={{ ['--chart-color' as string]: CATEGORY_META[p.category].colorVar }}
                aria-pressed={selected}
                onClick={() => toggle(p.category)}
                onMouseEnter={() => setActive(p.category)}
                onMouseLeave={() => setActive(null)}
                onFocus={() => setActive(p.category)}
                onBlur={() => setActive(null)}
              >
                <span className="cbc-swatch">
                  <CategoryIcon category={p.category} size={20} />
                </span>
                <span className="cbc-legend-name">
                  <span className="cbc-legend-label">{p.label}</span>
                  {selected && <span className="cbc-selected">Selected</span>}
                </span>
                <span className="cbc-legend-figures">
                  <span className="cbc-legend-value">{formatKg(p.kgCo2e)} kg</span>
                  <span className="cbc-legend-percent">{formatPercent(p.percent)}</span>
                </span>
              </button>
            </motion.li>
          );
        })}
      </motion.ul>

      <TextAlternativeTable data={table} />
    </section>
  );
}
