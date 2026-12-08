import type { EmissionFactorTable } from '../../domain';

export interface DataSource {
  name: string;
  /** Present when the factor table cites a URL for the source. */
  url?: string;
}

/** Notes in a citation string that describe a factor but are not a source. */
const NOT_A_SOURCE = /^zero direct operational emissions$/i;

/**
 * Unique sources cited by the factor table. A factor's `source` can hold several citations joined
 * by ";", each as "Name (https://url)" or "Name (note)". Duplicates are merged by name.
 */
export function listDataSources(table: EmissionFactorTable): DataSource[] {
  const byName = new Map<string, DataSource>();
  for (const factor of table.factors) {
    for (const part of factor.source.split(';')) {
      const text = part.trim();
      if (!text || NOT_A_SOURCE.test(text)) continue;
      const match = /^(.*?)\s*\((https?:\/\/[^)\s]+)\)$/.exec(text);
      const name = match ? match[1]!.trim() : text.replace(/\s*\([^)]*\)$/, '').trim();
      const url = match?.[2];
      const existing = byName.get(name);
      if (!existing) byName.set(name, url ? { name, url } : { name });
      else if (url && !existing.url) existing.url = url;
    }
  }
  return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name));
}
