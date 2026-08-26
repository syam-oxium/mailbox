'use client';

/**
 * The modal second bar (charted mechanic #1): idle it shows document controls — page count,
 * undo/redo, the mode pill; the moment a text block holds focus it swaps wholesale to the
 * rich-text toolbar (paragraph style, B/I/U, variable insert).
 */

import { Button, cn } from '@email-platform/ui';
import {
  Bold,
  Braces,
  Eye,
  Italic,
  PenLine,
  Redo2,
  Underline,
  Undo2,
} from 'lucide-react';
import type {
  Block,
  HeadingBlock,
  TextBlock,
} from '@email-platform/doc-authoring/domain/blocks';
import { paginate } from '@email-platform/doc-authoring/domain/blocks';
import { findAnywhere, updateAnywhere } from './block-ops';
import { useEditor } from './editor-context';

export function ContextToolbar({
  present,
  onTogglePresent,
}: {
  present: boolean;
  onTogglePresent: () => void;
}) {
  const { doc, api, focusedText, readOnly } = useEditor();
  const pages = paginate(doc.content).length;

  const focusedBlock = focusedText ? findAnywhere(doc.content, focusedText.blockId) : null;
  const textFocused =
    !present && focusedBlock && (focusedBlock.type === 'text' || focusedBlock.type === 'heading');

  return (
    <div className="flex h-11 shrink-0 items-center gap-2 border-b border-border bg-card px-4">
      {textFocused && focusedBlock ? (
        <RichTextControls block={focusedBlock} />
      ) : (
        <>
          <span className="text-xs tabular-nums text-muted-foreground">
            {pages} page{pages === 1 ? '' : 's'} · {doc.content.length} block
            {doc.content.length === 1 ? '' : 's'}
          </span>
          <span className="mx-1 h-4 w-px bg-border" aria-hidden="true" />
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Undo"
            disabled={!api.canUndo || readOnly || present}
            onClick={api.undo}
          >
            <Undo2 className="size-4" aria-hidden="true" />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Redo"
            disabled={!api.canRedo || readOnly || present}
            onClick={api.redo}
          >
            <Redo2 className="size-4" aria-hidden="true" />
          </Button>
        </>
      )}

      <span className="flex-1" />

      <Button
        variant={present ? 'default' : 'ghost'}
        size="sm"
        onClick={onTogglePresent}
        aria-pressed={present}
      >
        <Eye className="mr-1.5 size-4" aria-hidden="true" />
        {present ? 'Exit preview' : 'Preview'}
      </Button>
      <span
        className={cn(
          'flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium',
          readOnly
            ? 'bg-muted text-muted-foreground'
            : 'bg-primary/10 text-primary',
        )}
      >
        <PenLine className="size-3" aria-hidden="true" />
        {readOnly ? 'Read-only (sent)' : present ? 'Previewing' : 'Editing'}
      </span>
    </div>
  );
}

function RichTextControls({ block }: { block: Block }) {
  const { api } = useEditor();

  const setStyle = (style: 'text' | 1 | 2 | 3) => {
    api.apply((d) => ({
      ...d,
      content: updateAnywhere(d.content, block.id, (b) => {
        if (b.type !== 'text' && b.type !== 'heading') return b;
        if (style === 'text') {
          const next: TextBlock = { id: b.id, type: 'text', runs: b.runs };
          return next;
        }
        const next: HeadingBlock = { id: b.id, type: 'heading', level: style, runs: b.runs };
        return next;
      }),
    }));
  };

  const current = block.type === 'heading' ? String((block as HeadingBlock).level) : 'text';

  return (
    <>
      <select
        value={current}
        onChange={(e) => setStyle(e.target.value === 'text' ? 'text' : (Number(e.target.value) as 1 | 2 | 3))}
        aria-label="Paragraph style"
        className="h-7 rounded-md border border-input bg-transparent px-1.5 text-xs"
      >
        <option value="text">Normal text</option>
        <option value="1">Heading 1</option>
        <option value="2">Heading 2</option>
        <option value="3">Heading 3</option>
      </select>
      <span className="mx-1 h-4 w-px bg-border" aria-hidden="true" />
      <MarkButton mark="bold" label="Bold (⌘B)">
        <Bold className="size-4" aria-hidden="true" />
      </MarkButton>
      <MarkButton mark="italic" label="Italic (⌘I)">
        <Italic className="size-4" aria-hidden="true" />
      </MarkButton>
      <MarkButton mark="underline" label="Underline (⌘U)">
        <Underline className="size-4" aria-hidden="true" />
      </MarkButton>
      <span className="mx-1 h-4 w-px bg-border" aria-hidden="true" />
      <span className="flex items-center gap-1 text-xs text-muted-foreground">
        <Braces className="size-3.5" aria-hidden="true" />
        Insert variables from the Variables panel
      </span>
    </>
  );
}

function MarkButton({
  mark,
  label,
  children,
}: {
  mark: 'bold' | 'italic' | 'underline';
  label: string;
  children: React.ReactNode;
}) {
  const { focusedText } = useEditor();
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label={label}
      title={label}
      onMouseDown={(e) => e.preventDefault() /* keep the text selection */}
      onClick={() => focusedText?.execMark(mark)}
    >
      {children}
    </Button>
  );
}
