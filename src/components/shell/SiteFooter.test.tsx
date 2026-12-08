import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { EMISSION_FACTOR_TABLE } from '../../domain';
import { listDataSources } from './dataSources';
import { SiteFooter } from './SiteFooter';

describe('SiteFooter', () => {
  const html = renderToStaticMarkup(<SiteFooter />);

  it('is a footer landmark with a minimal nav and a sources disclosure', () => {
    expect(html).toContain('<footer');
    expect(html).toContain('aria-label="Footer"');
    expect(html).toContain('<details');
    expect(html).not.toContain('Breakdown');
  });

  it('shows the factor table version and each source once, without non-source notes', () => {
    expect(html).toContain(EMISSION_FACTOR_TABLE.version);
    const sources = listDataSources(EMISSION_FACTOR_TABLE);
    const names = sources.map((s) => s.name);
    expect(new Set(names).size).toBe(names.length);
    expect(names.length).toBeGreaterThan(0);
    for (const name of names) expect(html.split(name.replace(/&/g, '&amp;')).length - 1).toBe(1);
    expect(names.join('|').toLowerCase()).not.toContain('zero direct');
    expect(sources.find((s) => s.name.startsWith('US EPA GHG'))?.url).toBe(
      'https://www.epa.gov/climateleadership/ghg-emission-factors-hub',
    );
  });
});


