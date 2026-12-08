import { entryLabel } from '../../domain';
import { useAppState } from '../../state';
import { WarningCircleIcon } from '../icons';
import './factorTableNotice.css';


/**
 * Excluded-entry notice (Req 2.5) and skipped-record notice (Req 7.7). The factor table version and
 * citations (Req 6.7) live in the site footer.
 */
export function FactorTableNotice() {
  const { footprint, entries, skippedCount } = useAppState();
  const excluded = entries.filter((e) => footprint.excludedEntryIds.includes(e.id));

  if (excluded.length === 0 && skippedCount === 0) return null;
  return (
    <section className="ftn" aria-label="Data notices">
      {excluded.length > 0 && (
        <p className="ftn-notice" role="status">
          <WarningCircleIcon className="ftn-mark" size={20} weight="regular" aria-hidden="true" focusable="false" />
          <span>
            {excluded.length === 1 ? '1 entry has' : `${excluded.length} entries have`} no matching emission factor and{' '}
            {excluded.length === 1 ? 'is' : 'are'} excluded from the totals: {excluded.map(entryLabel).join('; ')}.
          </span>
        </p>
      )}

      {skippedCount > 0 && (
        <p className="ftn-notice" role="status">
          <WarningCircleIcon className="ftn-mark" size={20} weight="regular" aria-hidden="true" focusable="false" />
          <span>
            {skippedCount === 1 ? '1 stored record was' : `${skippedCount} stored records were`} invalid and skipped
            when loading.
          </span>
        </p>
      )}
    </section>
  );
}
