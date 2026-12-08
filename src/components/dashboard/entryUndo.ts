import { createContext, createElement, useContext, useMemo, useState, type ReactNode } from 'react';
import type { ActivityEntry } from '../../domain';

/** An entry deleted from a list, kept so the list can offer "Undo" until the next list action. */
export interface PendingUndo {
  /** Which list showed the entry. That list shows "Deleted ... Undo", and its section stays on screen. */
  listKey: string;
  entry: ActivityEntry;
  title: string;
}

export interface EntryUndo {
  pending: PendingUndo | null;
  setPending: (pending: PendingUndo | null) => void;
}

const EntryUndoContext = createContext<EntryUndo | null>(null);

/**
 * One pending undo per dashboard. It lives above the lists, so a section whose last entry was just
 * deleted can stay mounted and keep the Undo button reachable.
 */
export function EntryUndoProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<PendingUndo | null>(null);
  const value = useMemo<EntryUndo>(() => ({ pending, setPending }), [pending]);
  return createElement(EntryUndoContext.Provider, { value }, children);
}

/** The dashboard's pending undo. Outside an EntryUndoProvider each caller keeps its own. */
export function useEntryUndo(): EntryUndo {
  const shared = useContext(EntryUndoContext);
  const [pending, setPending] = useState<PendingUndo | null>(null);
  return shared ?? { pending, setPending };
}
