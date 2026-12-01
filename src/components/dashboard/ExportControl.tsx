import { useRef, useState, type ChangeEvent } from 'react';
import { downloadBackup } from '../../data/backup';
import type { DataStore } from '../../data/dataStore';
import { useAppState } from '../../state';
import { buildCsv, downloadCsv } from './csv';
import './exportControl.css';

export interface ExportControlProps {
  store: DataStore;
}

type Status = { kind: 'ok' | 'error'; message: string } | null;

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** CSV export (Req 6.6), JSON backup export/import (Req 8.1-8.3), and delete-all (Req 7.2). */
export function ExportControl({ store }: ExportControlProps) {
  const { footprint, recommendations, retry } = useAppState();
  const fileInput = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<Status>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  const exportCsv = () => {
    downloadCsv(buildCsv(footprint, recommendations));
    setStatus({ kind: 'ok', message: 'CSV downloaded.' });
  };

  const exportJson = async () => {
    setBusy(true);
    try {
      downloadBackup(await store.exportBackup());
      setStatus({ kind: 'ok', message: 'Backup downloaded.' });
    } catch (e) {
      setStatus({ kind: 'error', message: `Backup failed: ${messageOf(e)}` });
    } finally {
      setBusy(false);
    }
  };

  const importJson = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.target;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    setBusy(true);
    try {
      const result = await store.importBackup(await file.text());
      if (result.errors.length > 0) {
        setStatus({ kind: 'error', message: `Import failed: ${result.errors[0]}` });
      } else {
        await retry();
        const skipped = result.skipped > 0 ? `, ${result.skipped} skipped` : '';
        setStatus({ kind: 'ok', message: `Imported ${result.imported} entries${skipped}.` });
      }
    } catch (e) {
      setStatus({ kind: 'error', message: `Import failed: ${messageOf(e)}` });
    } finally {
      setBusy(false);
    }
  };

  const deleteAll = async () => {
    setBusy(true);
    try {
      await store.deleteAllData();
      await retry();
      setConfirming(false);
      setStatus({ kind: 'ok', message: 'All data deleted.' });
    } catch (e) {
      setStatus({ kind: 'error', message: `Delete failed: ${messageOf(e)}` });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="exc" aria-labelledby="exc-title">
      <h2 id="exc-title" className="exc-title">
        Export and data
      </h2>
      <div className="exc-actions">
        <button type="button" className="exc-button exc-button--primary" onClick={exportCsv}>
          Export CSV
        </button>
        <button type="button" className="exc-button" onClick={() => void exportJson()} disabled={busy}>
          Export backup (JSON)
        </button>
        <button type="button" className="exc-button" onClick={() => fileInput.current?.click()} disabled={busy}>
          Import backup
        </button>
        <input
          ref={fileInput}
          type="file"
          accept="application/json,.json"
          className="exc-file"
          aria-label="Import backup file"
          tabIndex={-1}
          onChange={(e) => void importJson(e)}
        />
        {!confirming && (
          <button type="button" className="exc-button exc-button--danger" onClick={() => setConfirming(true)} disabled={busy}>
            Delete all data
          </button>
        )}
      </div>

      {confirming && (
        <div className="exc-confirm" role="alertdialog" aria-labelledby="exc-confirm-text">
          <p id="exc-confirm-text">This permanently deletes all entries and settings from this device. Continue?</p>
          <button type="button" className="exc-button exc-button--danger" onClick={() => void deleteAll()} disabled={busy}>
            Yes, delete everything
          </button>
          <button type="button" className="exc-button" onClick={() => setConfirming(false)} disabled={busy}>
            Cancel
          </button>
        </div>
      )}

      {status && (
        <p className={`exc-status exc-status--${status.kind}`} role={status.kind === 'error' ? 'alert' : 'status'}>
          {status.kind === 'error' && (
            <span className="exc-mark" aria-hidden="true">
              !
            </span>
          )}
          {status.message}
        </p>
      )}
    </section>
  );
}
