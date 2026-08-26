'use client';

/**
 * Shared editor context: selection, panel routing, text-focus tracking for the rich-text toolbar
 * and variable insertion, and the pointer-based drag & drop engine (palette tiles and block
 * handles share one grammar: ghost chip follows the pointer, blue indicators mark the target,
 * `commitDrop` turns the gesture into an immutable content update).
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { commitDrop, payloadFitsColumn, type DragPayload, type DropTarget } from './block-ops';
import type { EditorDoc, EditorDocApi } from './editor-state';
import type { VariableDisplay } from './run-text';

export type PanelId = 'content' | 'recipients' | 'variables' | 'library' | 'design' | 'info';

export interface FocusedText {
  blockId: string;
  el: HTMLElement;
  /** Insert a variable chip at the caret (implemented by the focused RunEditor). */
  insertVariable: (name: string) => void;
  /** Toggle an inline mark on the current selection. */
  execMark: (mark: 'bold' | 'italic' | 'underline') => void;
}

interface DragState {
  payload: DragPayload;
  label: string;
  x: number;
  y: number;
  /** True once the pointer travelled far enough to count as a drag (vs a click). */
  active: boolean;
}

export interface EditorContextValue {
  readOnly: boolean;
  present: boolean;
  doc: EditorDoc;
  api: EditorDocApi;
  display: VariableDisplay;

  selectedId: string | null;
  select: (id: string | null) => void;

  /** One-shot focus handoff: set after inserting a text-bearing block; the RunEditor consumes it. */
  focusRequestId: string | null;
  requestFocus: (id: string | null) => void;

  activeRoleId: string;
  setActiveRoleId: (id: string) => void;

  panel: PanelId;
  setPanel: (panel: PanelId) => void;

  focusedText: FocusedText | null;
  setFocusedText: React.Dispatch<React.SetStateAction<FocusedText | null>>;

  drag: DragState | null;
  dropTarget: DropTarget | null;
  /**
   * Begin a drag from a palette tile or a block handle. `onTap` runs instead of a drop when the
   * pointer never travelled past the drag threshold (palette tiles use it as click-to-insert).
   */
  startDrag: (
    payload: DragPayload,
    label: string,
    e: ReactPointerEvent,
    onTap?: () => void,
  ) => void;
}

const EditorContext = createContext<EditorContextValue | null>(null);

export function useEditor(): EditorContextValue {
  const value = useContext(EditorContext);
  if (!value) throw new Error('useEditor must be used inside <EditorProvider>');
  return value;
}

const DRAG_THRESHOLD_PX = 5;

export function EditorProvider({
  readOnly,
  present,
  api,
  initialRoleId,
  children,
}: {
  readOnly: boolean;
  present: boolean;
  api: EditorDocApi;
  initialRoleId: string;
  children: ReactNode;
}) {
  const { doc } = api;
  const [selectedId, select] = useState<string | null>(null);
  const [focusRequestId, requestFocus] = useState<string | null>(null);
  const [activeRoleId, setActiveRoleId] = useState(initialRoleId);
  const [panel, setPanel] = useState<PanelId>('content');
  const [focusedText, setFocusedText] = useState<FocusedText | null>(null);
  const [drag, setDrag] = useState<DragState | null>(null);
  const [dropTarget, setDropTarget] = useState<DropTarget | null>(null);

  // Live refs so the window-level pointer handlers never read stale state.
  const contentRef = useRef(doc.content);
  contentRef.current = doc.content;
  const dragRef = useRef<DragState | null>(null);
  const targetRef = useRef<DropTarget | null>(null);

  const display = useMemo<VariableDisplay>(
    () => ({ values: doc.variableValues, defs: doc.variables }),
    [doc.variableValues, doc.variables],
  );

  /** Resolve the drop target under the pointer from the DOM's data attributes. */
  const resolveTarget = useCallback(
    (payload: DragPayload, x: number, y: number): DropTarget | null => {
      const el = document.elementFromPoint(x, y);
      if (!el) return null;
      const content = contentRef.current;
      const fitsColumn = payloadFitsColumn(content, payload);

      const colEl = el.closest<HTMLElement>('[data-col-drop]');
      if (colEl && fitsColumn) {
        const sectionId = colEl.dataset.sectionId!;
        const col = Number(colEl.dataset.col);
        const children = Array.from(colEl.querySelectorAll<HTMLElement>(':scope [data-child-id]'));
        let index = children.length;
        for (let i = 0; i < children.length; i++) {
          const rect = children[i]!.getBoundingClientRect();
          if (y < rect.top + rect.height / 2) {
            index = i;
            break;
          }
        }
        return { kind: 'column', sectionId, col, index };
      }

      const blockEl = el.closest<HTMLElement>('[data-top-block]');
      if (blockEl) {
        const blockId = blockEl.dataset.topBlock!;
        const index = Number(blockEl.dataset.index);
        const rect = blockEl.getBoundingClientRect();
        const isLeaf = blockEl.dataset.leaf === '1';
        if (isLeaf && fitsColumn) {
          const edge = Math.min(120, rect.width * 0.18);
          if (x < rect.left + edge) return { kind: 'side', blockId, side: 'left' };
          if (x > rect.right - edge) return { kind: 'side', blockId, side: 'right' };
        }
        return { kind: 'top', index: y < rect.top + rect.height / 2 ? index : index + 1 };
      }

      if (el.closest('[data-canvas]')) return { kind: 'top', index: content.length };
      return null;
    },
    [],
  );

  const startDrag = useCallback(
    (payload: DragPayload, label: string, e: ReactPointerEvent, onTap?: () => void) => {
      if (readOnly || present) return;
      if (e.button !== 0) return;
      e.preventDefault();
      const startX = e.clientX;
      const startY = e.clientY;
      dragRef.current = { payload, label, x: startX, y: startY, active: false };
      setDrag(dragRef.current);

      let raf = 0;
      const onMove = (ev: PointerEvent) => {
        const current = dragRef.current;
        if (!current) return;
        const active =
          current.active ||
          Math.abs(ev.clientX - startX) + Math.abs(ev.clientY - startY) > DRAG_THRESHOLD_PX;
        dragRef.current = { ...current, x: ev.clientX, y: ev.clientY, active };
        if (raf) return;
        raf = requestAnimationFrame(() => {
          raf = 0;
          const state = dragRef.current;
          if (!state) return;
          setDrag(state);
          const next = state.active ? resolveTarget(state.payload, state.x, state.y) : null;
          targetRef.current = next;
          setDropTarget(next);
        });
      };
      const finish = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', finish);
        document.body.style.userSelect = '';
        if (raf) cancelAnimationFrame(raf);
        dragRef.current = null;
        targetRef.current = null;
        setDrag(null);
        setDropTarget(null);
      };
      const onUp = () => {
        const state = dragRef.current;
        // A fast drag can release before the rAF target pass ran — resolve synchronously so the
        // drop never depends on animation-frame timing.
        const target =
          targetRef.current ??
          (state?.active ? resolveTarget(state.payload, state.x, state.y) : null);
        if (state?.active && target) {
          const next = commitDrop(contentRef.current, state.payload, target);
          if (next) {
            api.apply((d) => ({ ...d, content: next }));
            // Select what landed: moved blocks keep their id; fresh blocks are the newest id.
            if (state.payload.kind === 'move') select(state.payload.blockId);
          }
        } else if (state && !state.active) {
          onTap?.();
        }
        finish();
      };
      document.body.style.userSelect = 'none';
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', finish);
    },
    [api, present, readOnly, resolveTarget],
  );

  // Escape clears selection; Delete/Backspace never routes here (text editing owns them).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') select(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const value: EditorContextValue = {
    readOnly,
    present,
    doc,
    api,
    display,
    selectedId,
    select,
    focusRequestId,
    requestFocus,
    activeRoleId,
    setActiveRoleId,
    panel,
    setPanel,
    focusedText,
    setFocusedText,
    drag,
    dropTarget,
    startDrag,
  };

  return (
    <EditorContext.Provider value={value}>
      {children}
      {drag?.active && typeof document !== 'undefined'
        ? createPortal(<GhostChip label={drag.label} x={drag.x} y={drag.y} />, document.body)
        : null}
    </EditorContext.Provider>
  );
}

/** The white chip that follows the pointer during any drag. */
function GhostChip({ label, x, y }: { label: string; x: number; y: number }) {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed z-[100] flex items-center gap-1.5 rounded-md border border-border bg-card px-2.5 py-1.5 text-xs font-medium shadow-lg"
      style={{ left: x + 14, top: y + 10 }}
    >
      <span className="text-muted-foreground">⠿</span>
      {label}
    </div>
  );
}
