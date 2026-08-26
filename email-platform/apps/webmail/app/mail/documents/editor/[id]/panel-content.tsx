'use client';

/**
 * The Content panel: the two-tier palette charted from the reference flows — recipient-agnostic
 * BLOCKS above, recipient-owned FILLABLE FIELDS below, gated by a recipient selector. Tiles drag
 * onto the canvas with the shared ghost-chip grammar; a plain click inserts after the selection.
 */

import { cn } from '@email-platform/ui';
import {
  Calendar,
  CheckSquare,
  ChevronDown as DropdownIcon,
  CircleDot,
  FileSignature,
  GripVertical,
  Heading,
  Image as ImageIcon,
  Minus,
  PenLine,
  SeparatorHorizontal,
  Square,
  Table as TableIcon,
  Type,
} from 'lucide-react';
import type { FieldType } from '@email-platform/doc-authoring/domain/blocks';
import {
  commitDrop,
  fieldTypeLabel,
  findLocation,
  type DragPayload,
  type PaletteBlockType,
} from './block-ops';
import { useEditor } from './editor-context';
import { roleTint } from './field-view';

const BLOCK_TILES: { kind: PaletteBlockType; label: string; icon: typeof Type }[] = [
  { kind: 'text', label: 'Text', icon: Type },
  { kind: 'heading', label: 'Heading', icon: Heading },
  { kind: 'image', label: 'Image', icon: ImageIcon },
  { kind: 'table', label: 'Table', icon: TableIcon },
  { kind: 'section', label: 'Box / columns', icon: Square },
  { kind: 'divider', label: 'Divider', icon: Minus },
  { kind: 'page-break', label: 'Page break', icon: SeparatorHorizontal },
];

const FIELD_TILES: { type: FieldType; icon: typeof Type }[] = [
  { type: 'text', icon: Type },
  { type: 'signature', icon: FileSignature },
  { type: 'initials', icon: PenLine },
  { type: 'date', icon: Calendar },
  { type: 'checkbox', icon: CheckSquare },
  { type: 'radio', icon: CircleDot },
  { type: 'dropdown', icon: DropdownIcon },
];

export function ContentPanel() {
  const { doc, activeRoleId, setActiveRoleId } = useEditor();
  const activeRole = doc.roles.find((r) => r.id === activeRoleId) ?? doc.roles[0];

  return (
    <div className="space-y-6">
      <section>
        <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          Blocks
        </h3>
        <div className="grid grid-cols-2 gap-2">
          {BLOCK_TILES.map(({ kind, label, icon }) => (
            <PaletteTile
              key={kind}
              label={label}
              icon={icon}
              payload={{ kind: 'block', blockType: kind }}
            />
          ))}
        </div>
      </section>

      <section>
        <h3 className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          Fillable fields for
        </h3>
        <select
          value={activeRole?.id ?? ''}
          onChange={(e) => setActiveRoleId(e.target.value)}
          aria-label="Field recipient"
          className="mb-2.5 h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm"
        >
          {doc.roles.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </select>
        {activeRole ? (
          <div className="grid grid-cols-2 gap-2">
            {FIELD_TILES.map(({ type, icon }) => (
              <PaletteTile
                key={type}
                label={fieldTypeLabel(type)}
                icon={icon}
                payload={{ kind: 'field', fieldType: type, roleId: activeRole.id }}
                accent={activeRole.color}
              />
            ))}
          </div>
        ) : (
          <p className="rounded-md border border-dashed border-border px-3 py-4 text-center text-xs text-muted-foreground">
            Add a recipient first — fields are always owned by a recipient.
          </p>
        )}
        <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
          Drag a tile anywhere on the page — drop at a block&apos;s side to create columns. Fields
          take the recipient&apos;s colour.
        </p>
      </section>
    </div>
  );
}

function PaletteTile({
  label,
  icon: Icon,
  payload,
  accent,
}: {
  label: string;
  icon: typeof Type;
  payload: DragPayload;
  accent?: string;
}) {
  const { startDrag, api, doc, selectedId, select, requestFocus } = useEditor();

  const topIndexOf = (sectionId: string): number => {
    const at = doc.content.findIndex((b) => b.id === sectionId);
    return at >= 0 ? at : doc.content.length - 1;
  };

  // Click fallback (no drag movement): insert after the current selection, or at the end.
  const insertAfterSelection = () => {
    let index = doc.content.length;
    if (selectedId) {
      const location = findLocation(doc.content, selectedId);
      if (location)
        index = (location.scope === 'top' ? location.index : topIndexOf(location.sectionId)) + 1;
    }
    const next = commitDrop(doc.content, payload, { kind: 'top', index });
    if (!next) return;
    api.apply((d) => ({ ...d, content: next }));
    const inserted = next[Math.min(index, next.length - 1)];
    if (inserted) {
      select(inserted.id);
      if (inserted.type === 'text' || inserted.type === 'heading') requestFocus(inserted.id);
    }
  };

  return (
    <button
      type="button"
      onPointerDown={(e) => startDrag(payload, label, e, insertAfterSelection)}
      onClick={(e) => {
        // Keyboard activation (Enter/Space) has detail 0 and no pointer sequence.
        if (e.detail === 0) insertAfterSelection();
      }}
      className={cn(
        'group/tile flex cursor-grab items-center gap-2 rounded-lg border border-border bg-card px-2.5 py-2.5 text-left text-sm transition-colors hover:border-primary/50 hover:bg-accent active:cursor-grabbing',
      )}
      style={accent ? { backgroundColor: roleTint(accent, 0.06) } : undefined}
    >
      <GripVertical
        className="size-3 shrink-0 text-muted-foreground/0 transition-colors group-hover/tile:text-muted-foreground/70"
        aria-hidden="true"
      />
      <Icon
        className={cn('size-4 shrink-0', !accent && 'text-muted-foreground')}
        style={accent ? { color: accent } : undefined}
        aria-hidden="true"
      />
      <span className="truncate">{label}</span>
    </button>
  );
}
