import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import type { DataStore } from '../../data/dataStore';
import { EMISSION_FACTOR_TABLE, calculateFootprint, type ActivityEntry, type ReportingPeriod } from '../../domain';
import { easingPoints } from '../../design-system/tokens';
import { useReducedMotion } from '../../design-system/motion';
import { useAppState } from '../../state';
import { CategoryIcon } from '../CategoryIcon';
import { CATEGORY_META } from '../categoryMeta';
import { EntryForm } from '../EntryForm';
import { describeEntry } from '../entrySummary';
import { ArrowCounterClockwiseIcon, PencilSimpleIcon, TrashIcon, WarningCircleIcon } from '../icons';
import { formatKg } from './chartData';
import { useEntryUndo } from './entryUndo';
import './entryList.css';

export interface EntryListProps {
  /** Entries in display order. */
  entries: ActivityEntry[];
  /** The period the kg values are shown for. */
  period: ReportingPeriod;
  store: DataStore;
  /** Accessible name of the list, for example "Your activities". */
  label: string;
  /** Names this list for the undo message, for example "activities" or "day-2025-06-01". */
  listKey: string;
  /** Hides the period select in the inline editor (the signed-in daily log). */
  fixedPeriod?: ReportingPeriod;
  /** Rows shown before "Show all N". Default 5. */
  initialCount?: number;
}

type FocusTarget = { kind: 'edit'; id: string } | { kind: 'editor' } | { kind: 'undo' } | { kind: 'message' };

/**
 * Entries with their name, detail and kg CO2e, each with Edit and Delete. Edit opens the Entry_Form in
 * the row; Delete removes the entry at once and offers Undo, which saves the same entry again.
 */
export function EntryList({
  entries,
  period,
  store,
  label,
  listKey,
  fixedPeriod,
  initialCount = 5,
}: EntryListProps) {
  const app = useAppState();
  const { pending, setPending } = useEntryUndo();
  const reduced = useReducedMotion();
  const listId = useId();
  const [expanded, setExpanded] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [message, setMessage] = useState<{ kind: 'info' | 'error'; text: string } | null>(null);
  const focusNext = useRef<FocusTarget | null>(null);
  const editButtons = useRef(new Map<string, HTMLButtonElement>());
  const editorRef = useRef<HTMLDivElement>(null);
  const undoRef = useRef<HTMLButtonElement>(null);
  const messageRef = useRef<HTMLSpanElement>(null);
  const mounted = useRef(false);

  const kgById = useMemo(
    () =>
      new Map(calculateFootprint(entries, EMISSION_FACTOR_TABLE, period).entryResults.map((r) => [r.entryId, r.kgCo2e])),
    [entries, period],
  );

  useEffect(() => {
    mounted.current = true;
  }, []);

  // Moves focus once the render that needs it has committed (editor open, row back, Undo shown).
  useEffect(() => {
    const target = focusNext.current;
    if (!target) return;
    focusNext.current = null;
    if (target.kind === 'edit') editButtons.current.get(target.id)?.focus();
    else if (target.kind === 'undo') undoRef.current?.focus();
    else if (target.kind === 'message') messageRef.current?.focus();
    else editorRef.current?.querySelector<HTMLElement>('.ef-grid input, .ef-grid select')?.focus();
  });

  const undo = pending?.listKey === listKey ? pending : null;
  const shown = expanded ? entries : entries.slice(0, initialCount);

  /** Every list action replaces the previous message, including another list's Undo. */
  const beginAction = () => {
    setMessage(null);
    if (pending) setPending(null);
  };

  const startEdit = (id: string) => {
    beginAction();
    setEditingId(id);
    focusNext.current = { kind: 'editor' };
  };

  const closeEditor = (id: string) => {
    setEditingId(null);
    focusNext.current = { kind: 'edit', id };
  };

  const remove = async (entry: ActivityEntry) => {
    beginAction();
    const { title } = describeEntry(entry);
    // Set before the delete, so a section whose last entry goes stays on screen for the Undo.
    setPending({ listKey, entry, title });
    focusNext.current = { kind: 'undo' };
    try {
      await app.deleteEntry(entry.id);
    } catch {
      setPending(null);
      focusNext.current = null;
      setMessage({ kind: 'error', text: `Could not delete ${title}. Try again.` });
    }
  };

  const restore = async () => {
    if (!undo) return;
    try {
      await app.saveEntry(undo.entry);
      setPending(null);
      setMessage({ kind: 'info', text: `Restored ${undo.title}.` });
      focusNext.current = { kind: 'message' };
    } catch {
      setMessage({ kind: 'error', text: `Could not restore ${undo.title}. Try again.` });
    }
  };

  const enter = reduced ? { opacity: 0 } : { opacity: 0, y: 4 };
  const statusText = undo ? `Deleted ${undo.title}.` : message?.kind === 'info' ? message.text : '';

  return (
    <div className="el">
      {entries.length > 0 && (
        <ul className="el-list" id={listId} aria-label={label}>
          {shown.map((entry) => {
            const { title, detail } = describeEntry(entry);
            const meta = CATEGORY_META[entry.category];
            return (
              <motion.li
                key={entry.id}
                className="el-item"
                style={{ ['--el-cat' as string]: meta.colorVar }}
                initial={mounted.current ? enter : false}
                animate={{ opacity: 1, y: 0 }}
                layout={reduced ? false : 'position'}
                transition={{ duration: 0.2, ease: easingPoints.enter }}
              >
                {editingId === entry.id ? (
                  <div className="el-editor" ref={editorRef}>
                    <EntryForm
                      store={store}
                      entry={entry}
                      headingLevel={3}
                      fixedPeriod={fixedPeriod}
                      onCancel={() => closeEditor(entry.id)}
                      onSaved={(saved) => {
                        closeEditor(saved.id);
                        setMessage({ kind: 'info', text: `Updated ${describeEntry(saved).title}.` });
                      }}
                      onDeleted={() => {
                        setEditingId(null);
                        setPending({ listKey, entry, title });
                        focusNext.current = { kind: 'undo' };
                      }}
                    />
                  </div>
                ) : (
                  <div className="el-row">
                    <span className="el-icon">
                      <CategoryIcon category={entry.category} size={20} />
                    </span>
                    <span className="el-text">
                      <span className="el-title">{title}</span>
                      <span className="el-detail">{detail}</span>
                    </span>
                    <span className="el-kg">
                      {formatKg(kgById.get(entry.id) ?? 0)} kg<span className="sr-only"> CO2e</span>
                    </span>
                    <span className="el-actions">
                      <button
                        type="button"
                        className="el-icon-btn"
                        aria-label={`Edit ${title}`}
                        title={`Edit ${title}`}
                        ref={(el) => {
                          if (el) editButtons.current.set(entry.id, el);
                          else editButtons.current.delete(entry.id);
                        }}
                        onClick={() => startEdit(entry.id)}
                      >
                        <PencilSimpleIcon size={20} weight="regular" aria-hidden="true" focusable="false" />
                      </button>
                      <button
                        type="button"
                        className="el-icon-btn"
                        aria-label={`Delete ${title}`}
                        title={`Delete ${title}`}
                        onClick={() => void remove(entry)}
                      >
                        <TrashIcon size={20} weight="regular" aria-hidden="true" focusable="false" />
                      </button>
                    </span>
                  </div>
                )}
              </motion.li>
            );
          })}
        </ul>
      )}

      {entries.length > initialCount && (
        <button
          type="button"
          className="el-more"
          aria-expanded={expanded}
          aria-controls={listId}
          onClick={() => {
            beginAction();
            setExpanded((x) => !x);
          }}
        >
          {expanded ? 'Show fewer' : `Show all ${entries.length}`}
        </button>
      )}

      <div className={`el-status${statusText ? ' el-status--active' : ''}`} role="status">
        {statusText && (
          <span className="el-message" ref={messageRef} tabIndex={-1}>
            {statusText}
          </span>
        )}
        {undo && (
          <button type="button" ref={undoRef} className="el-undo" onClick={() => void restore()}>
            <ArrowCounterClockwiseIcon size={18} weight="regular" aria-hidden="true" focusable="false" />
            Undo
          </button>
        )}
      </div>
      {message?.kind === 'error' && (
        <p className="el-error" role="alert">
          <WarningCircleIcon size={18} weight="regular" aria-hidden="true" focusable="false" />
          {message.text}
        </p>
      )}
    </div>
  );
}
