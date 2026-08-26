'use client';

/**
 * Editor document state: one immutable `EditorDoc` snapshot plus an undo/redo history and the
 * debounced autosave. Every mutation goes through `apply` — typing coalesces into the previous
 * history entry (per block, within a short window) so undo steps stay meaningful.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import type { Block } from '@email-platform/doc-authoring/domain/blocks';
import type {
  RecipientBinding,
  RecipientRole,
} from '@email-platform/doc-authoring/domain/recipients';
import type {
  VariableDef,
  VariableValues,
} from '@email-platform/doc-authoring/domain/variables';
import type { DocumentTheme } from '@email-platform/doc-authoring/domain/theme';
import { saveDocument, type SaveDocumentPatch } from '../../authoring-actions';

export interface EditorDoc {
  title: string;
  content: Block[];
  variables: VariableDef[];
  variableValues: VariableValues;
  roles: RecipientRole[];
  bindings: RecipientBinding[];
  theme: DocumentTheme | null;
}

export type SaveState = 'idle' | 'saving' | 'saved' | 'error';

const MAX_HISTORY = 100;
const COALESCE_MS = 900;

export interface UseEditorDocOptions {
  id: string;
  initial: EditorDoc;
  readOnly: boolean;
  /** Autosave is suspended while a send is in flight (the send route persists the same patch). */
  sending: boolean;
  onSaveError: (message: string) => void;
}

export interface EditorDocApi {
  doc: EditorDoc;
  saveState: SaveState;
  canUndo: boolean;
  canRedo: boolean;
  /**
   * Apply an immutable update. `coalesceKey` marks high-frequency edits (typing in one block):
   * consecutive applies with the same key inside a short window share one history entry.
   */
  apply: (updater: (doc: EditorDoc) => EditorDoc, coalesceKey?: string) => void;
  undo: () => void;
  redo: () => void;
  /** The exact patch the autosave/send paths persist. */
  patch: () => SaveDocumentPatch;
}

export function useEditorDoc(options: UseEditorDocOptions): EditorDocApi {
  const { id, readOnly, sending, onSaveError } = options;
  const [doc, setDoc] = useState<EditorDoc>(options.initial);
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [historySizes, setHistorySizes] = useState({ past: 0, future: 0 });

  const past = useRef<EditorDoc[]>([]);
  const future = useRef<EditorDoc[]>([]);
  const lastCoalesce = useRef<{ key: string; at: number } | null>(null);
  const firstRender = useRef(true);

  const syncSizes = () =>
    setHistorySizes({ past: past.current.length, future: future.current.length });

  const apply = useCallback(
    (updater: (d: EditorDoc) => EditorDoc, coalesceKey?: string) => {
      setDoc((prev) => {
        const next = updater(prev);
        if (next === prev) return prev;
        const now = Date.now();
        const coalesced =
          coalesceKey !== undefined &&
          lastCoalesce.current?.key === coalesceKey &&
          now - lastCoalesce.current.at < COALESCE_MS;
        if (!coalesced) {
          past.current.push(prev);
          if (past.current.length > MAX_HISTORY) past.current.shift();
        }
        lastCoalesce.current = coalesceKey !== undefined ? { key: coalesceKey, at: now } : null;
        future.current = [];
        return next;
      });
      syncSizes();
    },
    [],
  );

  const undo = useCallback(() => {
    setDoc((current) => {
      const prev = past.current.pop();
      if (!prev) return current;
      future.current.push(current);
      lastCoalesce.current = null;
      return prev;
    });
    syncSizes();
  }, []);

  const redo = useCallback(() => {
    setDoc((current) => {
      const next = future.current.pop();
      if (!next) return current;
      past.current.push(current);
      lastCoalesce.current = null;
      return next;
    });
    syncSizes();
  }, []);

  const patch = useCallback(
    (): SaveDocumentPatch => ({
      title: doc.title,
      content: doc.content,
      variables: doc.variables,
      roles: doc.roles,
      variableValues: doc.variableValues,
      bindings: doc.bindings,
      theme: doc.theme,
    }),
    [doc],
  );

  // Debounced autosave whenever the document changes. Suspended while a send is in flight — a
  // debounce timer firing mid-send would race the draft→sent transition.
  useEffect(() => {
    if (readOnly || sending) return;
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    setSaveState('saving');
    const handle = setTimeout(async () => {
      const result = await saveDocument(id, patch());
      setSaveState(result.ok ? 'saved' : 'error');
      if (!result.ok) onSaveError(result.message ?? 'Save failed.');
    }, 700);
    return () => clearTimeout(handle);
  }, [patch, id, readOnly, sending, onSaveError]);

  return {
    doc,
    saveState,
    canUndo: historySizes.past > 0,
    canRedo: historySizes.future > 0,
    apply,
    undo,
    redo,
    patch,
  };
}
