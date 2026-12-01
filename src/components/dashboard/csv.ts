import { CATEGORIES, categoryLabel, type Footprint, type Recommendation } from '../../domain';

/** Quotes a CSV field when it contains a delimiter, quote, or line break (RFC 4180). */
export function escapeCsvField(value: string | number): string {
  const text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function row(fields: Array<string | number>): string {
  return fields.map(escapeCsvField).join(',');
}

/**
 * Pure CSV builder (Req 6.6). Contains the Footprint total, the category subtotals, and every
 * Recommendation, in three labeled sections. No I/O.
 */
export function buildCsv(footprint: Footprint, recommendations: readonly Recommendation[]): string {
  const lines: string[] = [];

  lines.push(row(['Footprint']));
  lines.push(row(['Reporting period', 'Total kg CO2e', 'Factor table version']));
  lines.push(row([footprint.reportingPeriod, footprint.totalKgCo2e, footprint.factorTableVersion]));
  lines.push('');

  lines.push(row(['Category subtotals']));
  lines.push(row(['Category', 'kg CO2e']));
  for (const category of CATEGORIES) {
    lines.push(row([categoryLabel(category), footprint.categorySubtotals[category]]));
  }
  lines.push('');

  lines.push(row(['Recommendations']));
  lines.push(row(['Title', 'Category', 'Estimated saving kg CO2e', 'Explanation']));
  for (const r of recommendations) {
    lines.push(row([r.title, categoryLabel(r.category), r.estimatedSavingKgCo2e, r.explanation]));
  }

  return lines.join('\r\n') + '\r\n';
}

/** Generates the CSV on the device and triggers a download. Blob + object URL only; no network (Req 7.5). */
export function downloadCsv(csv: string, filename = 'ecotrack-footprint.csv'): void {
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
