// One-off helper: prints size-adjusted fallback @font-face overrides for the
// self-hosted typefaces, computed from @capsizecss/metrics. Run with
// `node scripts/font-fallback-metrics.mjs` and paste the values into
// src/design-system/fonts.css when a typeface changes.
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { entireMetricsCollection: m } = require('@capsizecss/metrics/entireMetricsCollection');

const pct = (n) => `${(n * 100).toFixed(2)}%`;

function overrides(webKey, fallbackKey) {
  const web = m[webKey];
  const fb = m[fallbackKey];
  if (!web || !fb) throw new Error(`Missing metrics for ${webKey} or ${fallbackKey}`);
  const webAvg = web.xWidthAvg / web.unitsPerEm;
  const fbAvg = fb.xWidthAvg / fb.unitsPerEm;
  const sizeAdjust = webAvg / fbAvg;
  return {
    font: webKey,
    fallback: fb.familyName,
    'size-adjust': pct(sizeAdjust),
    'ascent-override': pct(web.ascent / web.unitsPerEm / sizeAdjust),
    'descent-override': pct(Math.abs(web.descent) / web.unitsPerEm / sizeAdjust),
    'line-gap-override': pct(web.lineGap / web.unitsPerEm / sizeAdjust),
  };
}

console.log(overrides('fraunces', 'timesNewRoman'));
console.log(overrides('fraunces', 'georgia'));
console.log(overrides('iBMPlexSans', 'arial'));
