import { EMISSION_FACTOR_TABLE, entryLabel } from '../../domain';
import { useAppState } from '../../state';
import './exportControl.css';

const CITATIONS = Array.from(new Set(EMISSION_FACTOR_TABLE.factors.map((f) => f.source))).sort();

/**
 * Factor table version and citations (Req 6.7), excluded-entry notice (Req 2.5), and
 * skipped-record notice (Req 7.7).
 */
export function FactorTableNotice() {
  const { footprint, entries, skippedCount } = useAppState();
  const excluded = entries.filter((e) => footprint.excludedEntryIds.includes(e.id));

  return (
    <section className="ftn" aria-labelledby="ftn-title">
      <h2 id="ftn-title" className="ftn-title">
        Emission factors
      </h2>
      <p className="ftn-version">
        Factor table version <strong>{footprint.factorTableVersion}</strong>
      </p>
      <ul className="ftn-citations" aria-label="Emission factor sources">
        {CITATIONS.map((source) => (
          <li key={source}>{source}</li>
        ))}
      </ul>

      {excluded.length > 0 && (
        <p className="ftn-notice" role="status">
          <span className="ftn-mark" aria-hidden="true">
            !
          </span>
          <span>
            {excluded.length === 1 ? '1 entry has' : `${excluded.length} entries have`} no matching emission factor and{' '}
            {excluded.length === 1 ? 'is' : 'are'} excluded from the totals: {excluded.map(entryLabel).join('; ')}.
          </span>
        </p>
      )}

      {skippedCount > 0 && (
        <p className="ftn-notice" role="status">
          <span className="ftn-mark" aria-hidden="true">
            !
          </span>
          <span>
            {skippedCount === 1 ? '1 stored record was' : `${skippedCount} stored records were`} invalid and skipped
            when loading.
          </span>
        </p>
      )}
    </section>
  );
}
