import { useEffect, useId, useRef, useState } from 'react';
import { isRemoteStore } from '../../auth/AccountControls';
import type { DataStore } from '../../data/dataStore';
import { useAppState } from '../../state';
import { ConfirmPanel } from './ConfirmPanel';
import './dataControls.css';

export interface DataControlsProps {
  /** The dashboard's store. Signed in it is the account store, and the copy says "from your account". */
  store: DataStore;
}

type Result = { kind: 'ok' | 'error'; message: string };

const entriesText = (n: number): string => `${n} ${n === 1 ? 'entry' : 'entries'}`;

function messageOf(error: unknown): string {
  return (error instanceof Error ? error.message : String(error)).replace(/\.+$/, '');
}

/**
 * "Your data": the one data action, "Remove my usage data" (Req 7.2). After an explicit confirmation it
 * removes every entry the user entered; signed in, the account's footprint snapshots go too. Settings,
 * the profile and the session stay. Rendered only while there are entries or a result to show.
 */
export function DataControls({ store }: DataControlsProps) {
  const { entries, clearEntries } = useAppState();
  const titleId = useId();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const resultRef = useRef<HTMLParagraphElement>(null);
  const returnFocus = useRef(false);
  const signedIn = isRemoteStore(store);
  const count = entries.length;

  // Cancel and Escape close the confirmation and return focus to the button that opened it.
  useEffect(() => {
    if (confirming || !returnFocus.current) return;
    returnFocus.current = false;
    triggerRef.current?.focus();
  }, [confirming]);

  // After the removal (or a failure) focus moves to the message, so it is read out.
  useEffect(() => {
    if (result) resultRef.current?.focus();
  }, [result]);

  if (count === 0 && !result) return null;

  const open = () => {
    setResult(null);
    setConfirming(true);
  };

  const cancel = () => {
    returnFocus.current = true;
    setConfirming(false);
  };

  const confirm = async () => {
    const removed = count;
    setBusy(true);
    try {
      await clearEntries();
      const waiting = isRemoteStore(store) && store.getStatus().pending > 0;
      setResult({
        kind: 'ok',
        message: `Removed ${entriesText(removed)}.${waiting ? " The change will sync when you're back online." : ''}`,
      });
    } catch (error) {
      setResult({ kind: 'error', message: `Could not remove your entries: ${messageOf(error)}. Nothing was removed.` });
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  };

  const where = signedIn ? 'from your account' : 'on this device';

  return (
    <section className="dc" aria-labelledby={titleId}>
      <h2 className="dc-title" id={titleId}>
        Your data
      </h2>
      {count > 0 && (
        <>
          <p className="dc-text">
            {signedIn
              ? 'Remove all usage you have entered from your account. Your account, name and settings stay.'
              : 'Remove the usage you have entered on this device. Your settings stay.'}
          </p>
          {confirming ? (
            <ConfirmPanel
              title={`Remove ${entriesText(count)}?`}
              description={`This removes all usage you have entered ${where}. This can't be undone.`}
              confirmLabel={`Remove ${entriesText(count)}`}
              busy={busy}
              onConfirm={() => void confirm()}
              onCancel={cancel}
            />
          ) : (
            <button type="button" ref={triggerRef} className="dc-button" onClick={open}>
              Remove my usage data
            </button>
          )}
        </>
      )}
      {result && (
        <p
          ref={resultRef}
          tabIndex={-1}
          className={`dc-result dc-result--${result.kind}`}
          role={result.kind === 'error' ? 'alert' : 'status'}
        >
          {result.message}
        </p>
      )}
    </section>
  );
}
