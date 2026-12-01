import { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { useMotionPreset, useReveal } from '../../design-system/motion';
import { useAppState } from '../../state';
import { CATEGORIES, type ReportingPeriod } from '../../domain';
import { CATEGORY_META } from '../categoryMeta';
import { CategoryIcon } from '../CategoryIcon';
import { buildTrendData, formatKg, formatPercent, trendTable, type TrendPoint } from './chartData';
import { TextAlternativeTable } from './TextAlternativeTable';
import './charts.css';

const WIDTH = 320;
const PAD = 4;
const BAR_W = WIDTH - PAD * 2;
const ROW_H = 56;
const BAR_H = 16;

/**
 * Custom SVG stacked bars of the footprint across Reporting_Period intervals (Req 6.1, 9.6).
 * Each interval is the footprint with every entry normalized to that interval, on one linear
 * scale, split by Category. The selected Category is emphasized (Req 6.3). Each row shows a
 * tooltip on hover and focus (Req 6.2).
 */
export function TrendChart() {
  const { entries, period, categoryFilter } = useAppState();
  const stagger = useReveal('stagger');
  const itemVariants = useMotionPreset('fadeUp');
  const [active, setActive] = useState<ReportingPeriod | null>(null);
  const points = useMemo(() => buildTrendData(entries), [entries]);
  const table = useMemo(() => trendTable(points), [points]);
  const max = Math.max(...points.map((p) => p.kgCo2e), 0);
  const shown = points.find((p) => p.period === active) ?? null;

  const describe = (p: TrendPoint) =>
    `${p.label}: ${formatKg(p.kgCo2e)} kg CO2e, ${formatPercent(p.percentOfYear)} of the year. ` +
    CATEGORIES.map((c) => `${CATEGORY_META[c].label} ${formatKg(p.categories[c])}`).join(', ');

  return (
    <section className="chart" aria-labelledby="trend-title">
      <h2 id="trend-title" className="chart-title">
        Footprint across intervals
      </h2>
      <p className="chart-note">
        All activity normalized to each interval on one scale. Selected interval: {period}.
      </p>

      <div className="chart-plot">
        <motion.svg
          {...stagger}
          className="chart-svg trend-svg"
          viewBox={`0 0 ${WIDTH} ${ROW_H * points.length}`}
          role="group"
          aria-label="Stacked bars of kg CO2e per interval, split by Category"
        >
          {points.map((p, i) => {
            const y = i * ROW_H;
            const scale = max > 0 ? BAR_W / max : 0;
            let x = PAD;
            return (
              <motion.g
                key={p.period}
                variants={itemVariants}
                className="trend-row"
                data-current={p.period === period}
                tabIndex={0}
                role="img"
                aria-label={describe(p)}
                onMouseEnter={() => setActive(p.period)}
                onMouseLeave={() => setActive(null)}
                onFocus={() => setActive(p.period)}
                onBlur={() => setActive(null)}
              >
                <rect x={0} y={y} width={WIDTH} height={ROW_H} fill="transparent" />
                <text x={PAD} y={y + 20} className="trend-label">
                  {p.label}
                </text>
                <text x={WIDTH - PAD} y={y + 20} textAnchor="end" className="trend-value">
                  {formatKg(p.kgCo2e)} kg CO2e
                </text>
                <rect x={PAD} y={y + 30} width={BAR_W} height={BAR_H} rx={3} className="trend-track" />
                {CATEGORIES.map((c) => {
                  const raw = p.categories[c] * scale;
                  if (raw <= 0) return null;
                  const w = Math.max(raw, 2);
                  const rect = (
                    <rect
                      key={c}
                      x={x}
                      y={y + 30}
                      width={w}
                      height={BAR_H}
                      fill={CATEGORY_META[c].colorVar}
                      opacity={categoryFilter && categoryFilter !== c ? 0.3 : 1}
                    />
                  );
                  x += w;
                  return rect;
                })}
              </motion.g>
            );
          })}
        </motion.svg>

        <div className="chart-tooltip" aria-hidden="true" data-visible={shown !== null}>
          {shown ? (
            <>
              <strong>{shown.label}</strong>
              <span>
                {formatKg(shown.kgCo2e)} kg CO2e · {formatPercent(shown.percentOfYear)} of the year
              </span>
            </>
          ) : (
            <span>Hover or focus a row for details</span>
          )}
        </div>
      </div>

      <ul className="trend-legend">
        {CATEGORIES.map((c) => (
          <li
            key={c}
            className="trend-legend-item"
            style={{ ['--chart-color' as string]: CATEGORY_META[c].colorVar }}
          >
            <span className="cbc-swatch">
              <CategoryIcon category={c} size={16} />
            </span>
            {CATEGORY_META[c].label}
          </li>
        ))}
      </ul>

      <TextAlternativeTable data={table} />
    </section>
  );
}
