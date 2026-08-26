'use client';

/**
 * Per-block chrome shared by every block on the canvas: hover/selection outline, the ⠿ drag
 * handle (re-drag uses the same grammar as palette drags), the floating dark toolbar above the
 * selected block (type-specific prefix + universal duplicate/delete suffix), and the blue drop
 * indicators that preview where a drag would land.
 */

import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import { cn } from '@email-platform/ui';
import { ArrowDown, ArrowUp, Copy, GripVertical, Trash2 } from 'lucide-react';
import { moveBlock, type Block } from '@email-platform/doc-authoring/domain/blocks';
import { sectionMoveChild } from '@email-platform/doc-authoring/domain/blocks';
import { duplicateAt, findLocation, removeAnywhere } from './block-ops';
import { useEditor } from './editor-context';

export function blockDragLabel(block: Block): string {
  switch (block.type) {
    case 'heading':
      return 'Heading';
    case 'text':
      return 'Text';
    case 'image':
      return 'Image';
    case 'table':
      return 'Table';
    case 'divider':
      return 'Divider';
    case 'page-break':
      return 'Page break';
    case 'section':
      return 'Section';
    case 'field':
      return 'Field';
  }
}

interface BlockFrameProps {
  block: Block;
  /** Top-level index within the whole content array (drop indexing); nested children pass -1. */
  index: number;
  nested?: boolean;
  /** Toolbar buttons rendered before the universal suffix (heading levels, table ops, …). */
  toolbarPrefix?: ReactNode;
  children: ReactNode;
}

export function BlockFrame({ block, index, nested, toolbarPrefix, children }: BlockFrameProps) {
  const { readOnly, present, selectedId, select, startDrag, drag, dropTarget, api } = useEditor();
  const selected = selectedId === block.id;
  const interactive = !readOnly && !present;

  const isDragOrigin =
    drag?.active && drag.payload.kind === 'move' && drag.payload.blockId === block.id;

  const topLine =
    !nested && dropTarget?.kind === 'top' && drag?.active && dropTarget.index === index;
  const sideTarget =
    !nested && dropTarget?.kind === 'side' && drag?.active && dropTarget.blockId === block.id
      ? dropTarget.side
      : null;

  const onHandleDown = (e: ReactPointerEvent) => {
    select(block.id);
    startDrag({ kind: 'move', blockId: block.id }, blockDragLabel(block), e);
  };

  const remove = () => {
    api.apply((d) => ({ ...d, content: removeAnywhere(d.content, block.id) }));
    select(null);
  };
  const duplicate = () => api.apply((d) => ({ ...d, content: duplicateAt(d.content, block.id) }));
  const move = (dir: -1 | 1) =>
    api.apply((d) => {
      const location = findLocation(d.content, block.id);
      if (!location) return d;
      if (location.scope === 'top')
        return { ...d, content: moveBlock(d.content, location.index, location.index + dir) };
      return {
        ...d,
        content: d.content.map((b) =>
          b.type === 'section' && b.id === location.sectionId
            ? sectionMoveChild(b, block.id, dir)
            : b,
        ),
      };
    });

  if (present) {
    return <div className={nested ? 'py-0.5' : 'px-1 py-0.5'}>{children}</div>;
  }

  return (
    <div
      {...(nested
        ? { 'data-child-id': block.id }
        : {
            'data-top-block': block.id,
            'data-index': index,
            'data-leaf': block.type !== 'section' && block.type !== 'page-break' ? '1' : '0',
          })}
      onMouseDown={(e) => {
        e.stopPropagation();
        select(block.id);
      }}
      className={cn(
        'group/block relative rounded-md transition-colors',
        nested ? 'px-1 py-0.5' : 'px-1.5 py-1',
        interactive && 'hover:ring-1 hover:ring-border',
        selected && interactive && 'ring-1 ring-primary/60',
        isDragOrigin && 'opacity-40',
      )}
    >
      {/* Drop indicators */}
      {topLine && (
        <span className="pointer-events-none absolute -top-[3px] left-0 right-0 z-10 h-[3px] rounded bg-primary" />
      )}
      {sideTarget && (
        <span
          className={cn(
            'pointer-events-none absolute bottom-1 top-1 z-10 w-[3px] rounded bg-primary',
            sideTarget === 'left' ? '-left-[3px]' : '-right-[3px]',
          )}
        />
      )}

      {/* Drag handle */}
      {interactive && (
        <button
          type="button"
          aria-label="Drag to move"
          onPointerDown={onHandleDown}
          onMouseDown={(e) => e.stopPropagation()}
          className={cn(
            'absolute top-1.5 z-10 flex h-6 w-5 cursor-grab items-center justify-center rounded text-muted-foreground/70 opacity-0 transition-opacity hover:bg-accent hover:text-foreground active:cursor-grabbing',
            nested ? '-left-5' : '-left-7',
            (selected || undefined) && 'opacity-100',
            'group-hover/block:opacity-100',
          )}
        >
          <GripVertical className="size-4" aria-hidden="true" />
        </button>
      )}

      {children}

      {/* Floating dark toolbar */}
      {selected && interactive && (
        <div
          onMouseDown={(e) => {
            e.stopPropagation();
            e.preventDefault(); // keep text focus where it is
          }}
          className="absolute -top-4 right-0 z-20 flex items-center gap-0.5 rounded-lg bg-zinc-900 p-1 text-zinc-100 shadow-lg dark:bg-zinc-800"
          role="toolbar"
          aria-label="Block actions"
        >
          {toolbarPrefix}
          {toolbarPrefix ? <ToolbarDivider /> : null}
          <ToolbarButton label="Move up" onClick={() => move(-1)}>
            <ArrowUp className="size-3.5" aria-hidden="true" />
          </ToolbarButton>
          <ToolbarButton label="Move down" onClick={() => move(1)}>
            <ArrowDown className="size-3.5" aria-hidden="true" />
          </ToolbarButton>
          <ToolbarButton label="Duplicate" onClick={duplicate}>
            <Copy className="size-3.5" aria-hidden="true" />
          </ToolbarButton>
          <ToolbarDivider />
          <ToolbarButton label="Delete" onClick={remove} destructive>
            <Trash2 className="size-3.5" aria-hidden="true" />
          </ToolbarButton>
        </div>
      )}
    </div>
  );
}

export function ToolbarButton({
  label,
  onClick,
  active,
  destructive,
  children,
}: {
  label: string;
  onClick: () => void;
  active?: boolean;
  destructive?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        'flex h-6 min-w-6 items-center justify-center rounded px-1 text-xs transition-colors',
        active ? 'bg-zinc-600' : 'hover:bg-zinc-700',
        destructive && 'hover:bg-red-600/80',
      )}
    >
      {children}
    </button>
  );
}

export function ToolbarDivider() {
  return <span className="mx-0.5 h-4 w-px bg-zinc-700" aria-hidden="true" />;
}
