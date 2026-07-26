'use client';

import { useState } from 'react';
import { Button, Input, cn } from '@email-platform/ui';
import { ArrowDown, ArrowUp, GripVertical, Plus, Trash2 } from 'lucide-react';
// Pure domain only — subpath imports keep react-pdf / node:fs out of the client bundle.
import {
  MAX_SECTION_COLUMNS,
  sectionInsertChild,
  sectionMoveChild,
  sectionRemoveChild,
  sectionSetColumns,
  sectionUpdateChild,
  type Block,
  type FieldType,
  type HeadingBlock,
  type ImageBlock,
  type Run,
  type SectionBlock,
  type SectionChild,
  type SectionStyle,
  type TableBlock,
  type TextBlock,
} from '@email-platform/doc-authoring/domain/blocks';
import type { RecipientRole } from '@email-platform/doc-authoring/domain/recipients';
import {
  parseEditableText,
  runsToEditableText,
} from '@email-platform/doc-authoring/domain/variables';

const FIELD_LABEL: Record<FieldType, string> = {
  signature: 'Signature',
  initials: 'Initials',
  text: 'Text field',
  date: 'Date',
  checkbox: 'Checkbox',
};

function uid(prefix: string): string {
  return `${prefix}-${crypto.randomUUID()}`;
}

/** Factory for a fresh block of the given kind (client-side). */
export function newBlock(kind: Block['type'], roleId?: string): Block {
  switch (kind) {
    case 'heading':
      return { id: uid('b'), type: 'heading', level: 2, runs: [{ text: 'Heading' }] };
    case 'text':
      return { id: uid('b'), type: 'text', runs: [{ text: '' }] };
    case 'image':
      return { id: uid('b'), type: 'image', src: '', alt: '', width: 1 };
    case 'table':
      return {
        id: uid('b'),
        type: 'table',
        header: true,
        rows: [
          [[{ text: 'Item' }], [{ text: 'Price' }]],
          [[{ text: '' }], [{ text: '' }]],
        ],
      };
    case 'divider':
      return { id: uid('b'), type: 'divider' };
    case 'page-break':
      return { id: uid('b'), type: 'page-break' };
    case 'section':
      return newSection(1);
    case 'field':
      return {
        id: uid('b'),
        type: 'field',
        fieldType: 'signature',
        roleId: roleId ?? '',
        label: 'Signature',
        required: true,
      };
  }
}

/**
 * A fresh layout container. A single-column "box" starts with a visible tint (that's the point of
 * a box); multi-column layouts start transparent so they read as pure structure.
 */
export function newSection(cols: 1 | 2 | 3): SectionBlock {
  return {
    id: uid('b'),
    type: 'section',
    style: cols === 1 ? { backgroundColor: '#eef2ff', padding: 16 } : { padding: 12 },
    columns: Array.from({ length: cols }, (): SectionChild[] => []),
  };
}

export function fieldTypeLabel(t: FieldType): string {
  return FIELD_LABEL[t];
}

interface BlockEditorProps {
  block: Block;
  roles: RecipientRole[];
  selected: boolean;
  /** Inside a section column: tighter chrome, no left grip (it would bleed into the next column). */
  nested?: boolean;
  /** Shared selection id, threaded down so blocks inside section columns can be selected too. */
  selectedId?: string | null;
  /** Role the side panel's field picker currently targets — used by the in-column add menu. */
  fieldRoleId?: string;
  onSelect: () => void;
  onSelectId?: (id: string) => void;
  onChange: (next: Block) => void;
  onRemove: () => void;
  onMove: (dir: -1 | 1) => void;
  /**
   * Focus tracking for "insert variable": reports the focused textarea plus its block id. The
   * editor resolves the id against CURRENT state at insert time (domain `updateRunsById`) — a
   * captured closure would write back a stale snapshot of the block/section, losing edits made
   * after focus.
   */
  registerTextarea: (el: HTMLTextAreaElement | null, blockId?: string) => void;
}

export function BlockEditor(props: BlockEditorProps) {
  const { selected } = props;
  return (
    <div
      onMouseDown={(e) => {
        e.stopPropagation(); // a click inside a column must not bubble up and select the section
        props.onSelect();
      }}
      className={cn(
        'group relative rounded-lg border transition-colors',
        props.nested ? 'px-2 py-1.5' : 'px-3 py-2',
        selected ? 'border-primary/60 bg-primary/[0.03]' : 'border-transparent hover:border-border',
      )}
    >
      {!props.nested && (
        <div
          className={cn(
            'absolute -left-9 top-1 flex flex-col items-center gap-0.5 opacity-0 transition-opacity',
            selected ? 'opacity-100' : 'group-hover:opacity-100',
          )}
        >
          <GripVertical className="size-4 text-muted-foreground" aria-hidden="true" />
        </div>
      )}
      <BlockBody {...props} />
      {selected && (
        <div className="absolute -right-1 -top-3 flex items-center gap-0.5 rounded-md border border-border bg-card p-0.5 shadow-soft">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Move up"
            onClick={() => props.onMove(-1)}
          >
            <ArrowUp className="size-3.5" aria-hidden="true" />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Move down"
            onClick={() => props.onMove(1)}
          >
            <ArrowDown className="size-3.5" aria-hidden="true" />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Delete block"
            className="text-muted-foreground hover:text-destructive"
            onClick={props.onRemove}
          >
            <Trash2 className="size-3.5" aria-hidden="true" />
          </Button>
        </div>
      )}
    </div>
  );
}

function BlockBody(props: BlockEditorProps) {
  const { block, roles, onChange, registerTextarea } = props;
  switch (block.type) {
    case 'heading':
      return <HeadingBody block={block} onChange={onChange} registerTextarea={registerTextarea} />;
    case 'text':
      return <TextBody block={block} onChange={onChange} registerTextarea={registerTextarea} />;
    case 'image':
      return <ImageBody block={block} onChange={onChange} />;
    case 'table':
      return <TableBody block={block} onChange={onChange} />;
    case 'divider':
      return <hr className="my-2 border-border" />;
    case 'page-break':
      return (
        <div className="flex items-center gap-2 py-1 text-xs uppercase tracking-wide text-muted-foreground">
          <span className="h-px flex-1 bg-border" />
          Page break
          <span className="h-px flex-1 bg-border" />
        </div>
      );
    case 'section':
      return <SectionBody {...props} block={block} />;
    case 'field':
      return <FieldBody block={block} roles={roles} onChange={onChange} />;
  }
}

const HEADING_CLASS: Record<1 | 2 | 3, string> = {
  1: 'text-2xl font-semibold',
  2: 'text-xl font-semibold',
  3: 'text-lg font-semibold',
};

function AutoTextarea({
  value,
  onChange,
  className,
  placeholder,
  registerTextarea,
}: {
  value: string;
  onChange: (v: string) => void;
  className?: string;
  placeholder?: string;
  registerTextarea?: (el: HTMLTextAreaElement | null) => void;
}) {
  const grow = (el: HTMLTextAreaElement | null) => {
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  };
  return (
    <textarea
      // Register on focus only — registering from the ref callback would clobber the tracked
      // "focused" textarea with the last-rendered one on every re-render.
      ref={grow}
      value={value}
      placeholder={placeholder}
      onFocus={(e) => registerTextarea?.(e.currentTarget)}
      onChange={(e) => {
        grow(e.currentTarget);
        onChange(e.currentTarget.value);
      }}
      rows={1}
      className={cn(
        'w-full resize-none bg-transparent outline-none placeholder:text-muted-foreground/60',
        className,
      )}
    />
  );
}

function HeadingBody({
  block,
  onChange,
  registerTextarea,
}: {
  block: HeadingBlock;
  onChange: (b: Block) => void;
  registerTextarea: BlockEditorProps['registerTextarea'];
}) {
  return (
    <div className="flex items-start gap-2">
      <select
        value={block.level}
        onChange={(e) => onChange({ ...block, level: Number(e.target.value) as 1 | 2 | 3 })}
        aria-label="Heading level"
        className="mt-1 h-7 shrink-0 rounded border border-input bg-transparent px-1 text-xs"
      >
        <option value={1}>H1</option>
        <option value={2}>H2</option>
        <option value={3}>H3</option>
      </select>
      <AutoTextarea
        value={runsToEditableText(block.runs)}
        onChange={(v) => onChange({ ...block, runs: parseEditableText(v) })}
        registerTextarea={(el) => registerTextarea(el, block.id)}
        placeholder="Heading"
        className={HEADING_CLASS[block.level]}
      />
    </div>
  );
}

function TextBody({
  block,
  onChange,
  registerTextarea,
}: {
  block: TextBlock;
  onChange: (b: Block) => void;
  registerTextarea: BlockEditorProps['registerTextarea'];
}) {
  return (
    <AutoTextarea
      value={runsToEditableText(block.runs)}
      onChange={(v) => onChange({ ...block, runs: parseEditableText(v) })}
      registerTextarea={(el) => registerTextarea(el, block.id)}
      placeholder="Type text, and insert variables like {{Client.Company}}…"
      className="text-sm leading-relaxed"
    />
  );
}

function ImageBody({ block, onChange }: { block: ImageBlock; onChange: (b: Block) => void }) {
  const onFile = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => onChange({ ...block, src: String(reader.result) });
    reader.readAsDataURL(file);
  };
  return (
    <div className="space-y-2">
      {block.src ? (
        <img
          src={block.src}
          alt={block.alt}
          style={{ width: `${Math.round(block.width * 100)}%` }}
          className="rounded"
        />
      ) : (
        <label className="flex h-28 cursor-pointer items-center justify-center rounded-lg border border-dashed border-border text-sm text-muted-foreground">
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            className="hidden"
            onChange={(e) => onFile(e.target.files?.[0])}
          />
          Click to add an image
        </label>
      )}
      {block.src && (
        <div className="flex items-center gap-2">
          <Input
            value={block.alt}
            onChange={(e) => onChange({ ...block, alt: e.target.value })}
            placeholder="Alt text"
            className="h-7 flex-1 text-xs"
          />
          <input
            type="range"
            min={20}
            max={100}
            value={Math.round(block.width * 100)}
            onChange={(e) => onChange({ ...block, width: Number(e.target.value) / 100 })}
            aria-label="Image width"
          />
        </div>
      )}
    </div>
  );
}

function TableBody({ block, onChange }: { block: TableBlock; onChange: (b: Block) => void }) {
  const setCell = (r: number, c: number, value: string): void => {
    const rows = block.rows.map((row, ri) =>
      row.map((cell, ci) => (ri === r && ci === c ? parseEditableText(value) : cell)),
    );
    onChange({ ...block, rows });
  };
  const cols = block.rows[0]?.length ?? 0;
  const cellText = (cell: Run[]): string => runsToEditableText(cell);
  const addRow = (): void =>
    onChange({
      ...block,
      rows: [...block.rows, Array.from({ length: cols }, () => [{ text: '' }])],
    });
  const addCol = (): void =>
    onChange({ ...block, rows: block.rows.map((row) => [...row, [{ text: '' }]]) });

  return (
    <div className="space-y-2">
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-sm">
          <tbody>
            {block.rows.map((row, r) => (
              <tr key={r}>
                {row.map((cell, c) => (
                  <td key={c} className="border border-border p-0">
                    <input
                      value={cellText(cell)}
                      onChange={(e) => setCell(r, c, e.target.value)}
                      className={cn(
                        'w-full bg-transparent px-2 py-1 outline-none',
                        block.header && r === 0 && 'font-semibold',
                      )}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex items-center gap-2 text-xs">
        <Button variant="outline" size="sm" onClick={addRow}>
          + Row
        </Button>
        <Button variant="outline" size="sm" onClick={addCol}>
          + Column
        </Button>
        <label className="ml-2 flex items-center gap-1 text-muted-foreground">
          <input
            type="checkbox"
            checked={block.header}
            onChange={(e) => onChange({ ...block, header: e.target.checked })}
          />
          Header row
        </label>
      </div>
    </div>
  );
}

// ── Section (layout container) ───────────────────────────────────────────────

/** null = transparent; the rest are soft fills that keep text readable in the PDF too. */
const SECTION_BG_PRESETS: (string | null)[] = [
  null,
  '#f8fafc',
  '#eef2ff',
  '#fef3c7',
  '#dcfce7',
  '#fee2e2',
  '#e0f2fe',
];

const SECTION_PADDINGS: { label: string; value: number }[] = [
  { label: 'S', value: 8 },
  { label: 'M', value: 16 },
  { label: 'L', value: 24 },
];

const SECTION_BORDER_COLOR = '#cbd5e1';

/**
 * Ink colour that stays readable on a custom section fill: the PDF always draws near-black ink,
 * so mirror it on light fills; keep a light ink for dark fills. Without this, dark-theme
 * foreground text disappears on light backgrounds.
 */
function inkFor(backgroundColor: string | undefined): string | undefined {
  const m = /^#?([0-9a-f]{6})$/i.exec(backgroundColor?.trim() ?? '');
  if (!m) return undefined;
  const n = parseInt(m[1]!, 16);
  const luminance =
    (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
  return luminance > 0.5 ? '#1f2430' : '#f8fafc';
}

const CHILD_KINDS: { kind: 'text' | 'heading' | 'table' | 'image' | 'divider'; label: string }[] = [
  { kind: 'text', label: 'Text' },
  { kind: 'heading', label: 'Heading' },
  { kind: 'table', label: 'Table' },
  { kind: 'image', label: 'Image' },
  { kind: 'divider', label: 'Divider' },
];

function SectionBody(props: BlockEditorProps & { block: SectionBlock }) {
  const { block: s, roles, selected, selectedId, onSelectId, onChange, registerTextarea } = props;
  const [menuCol, setMenuCol] = useState<number | null>(null);

  const setStyle = (patch: Partial<SectionStyle>) =>
    onChange({ ...s, style: { ...s.style, ...patch } });
  const addChild = (col: number, child: SectionChild) => {
    onChange(sectionInsertChild(s, col, child));
    setMenuCol(null);
    onSelectId?.(child.id);
  };

  return (
    <div className="space-y-2">
      {selected && (
        <div
          onMouseDown={(e) => e.stopPropagation()}
          className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-md border border-border bg-card px-2 py-1.5 text-xs"
        >
          <span className="flex items-center gap-1" role="group" aria-label="Columns">
            {Array.from({ length: MAX_SECTION_COLUMNS }, (_, i) => i + 1).map((n) => (
              <button
                key={n}
                onClick={() => {
                  setMenuCol(null); // a stale open-menu index would re-open on a later column
                  onChange(sectionSetColumns(s, n));
                }}
                aria-label={`${n} column${n > 1 ? 's' : ''}`}
                aria-pressed={s.columns.length === n}
                className={cn(
                  'rounded border px-1.5 py-0.5',
                  s.columns.length === n
                    ? 'border-primary bg-primary/10 font-medium'
                    : 'border-input text-muted-foreground hover:border-primary/50',
                )}
              >
                {n}
              </button>
            ))}
            <span className="ml-0.5 text-muted-foreground">col</span>
          </span>

          <span className="flex items-center gap-1" role="group" aria-label="Background colour">
            {SECTION_BG_PRESETS.map((color) => (
              <button
                key={color ?? 'none'}
                onClick={() => setStyle({ backgroundColor: color ?? undefined })}
                aria-label={color ? `Background ${color}` : 'No background'}
                aria-pressed={(s.style.backgroundColor ?? null) === color}
                className={cn(
                  'relative size-5 rounded-full border',
                  (s.style.backgroundColor ?? null) === color
                    ? 'border-primary ring-1 ring-primary'
                    : 'border-border',
                )}
                style={{ backgroundColor: color ?? 'transparent' }}
              >
                {color === null && (
                  <span className="absolute inset-0 m-auto h-px w-3 rotate-45 bg-destructive" />
                )}
              </button>
            ))}
            <input
              type="color"
              value={s.style.backgroundColor ?? '#ffffff'}
              onChange={(e) => setStyle({ backgroundColor: e.target.value })}
              aria-label="Custom background colour"
              className="size-5 cursor-pointer rounded border border-border bg-transparent p-0"
            />
          </span>

          <label className="flex items-center gap-1 text-muted-foreground">
            <input
              type="checkbox"
              checked={Boolean(s.style.borderColor)}
              onChange={(e) =>
                setStyle({ borderColor: e.target.checked ? SECTION_BORDER_COLOR : undefined })
              }
            />
            Border
          </label>

          <span className="flex items-center gap-1" role="group" aria-label="Padding">
            {SECTION_PADDINGS.map(({ label, value }) => (
              <button
                key={label}
                onClick={() => setStyle({ padding: value })}
                aria-label={`Padding ${label}`}
                aria-pressed={s.style.padding === value}
                className={cn(
                  'rounded border px-1.5 py-0.5',
                  s.style.padding === value
                    ? 'border-primary bg-primary/10 font-medium'
                    : 'border-input text-muted-foreground hover:border-primary/50',
                )}
              >
                {label}
              </button>
            ))}
            <span className="ml-0.5 text-muted-foreground">pad</span>
          </span>
        </div>
      )}

      <div
        className="rounded-lg"
        style={{
          backgroundColor: s.style.backgroundColor,
          border: s.style.borderColor ? `1px solid ${s.style.borderColor}` : undefined,
          padding: s.style.padding,
          color: inkFor(s.style.backgroundColor),
        }}
      >
        <div
          className="grid gap-3"
          style={{ gridTemplateColumns: `repeat(${s.columns.length}, minmax(0, 1fr))` }}
        >
          {s.columns.map((column, i) => (
            <div key={i} className="min-w-0 space-y-1">
              {column.length === 0 && (
                <div className="rounded-md border border-dashed border-border/70 px-2 py-3 text-center text-xs text-muted-foreground">
                  Empty column
                </div>
              )}
              {column.map((child) => (
                <BlockEditor
                  key={child.id}
                  block={child}
                  roles={roles}
                  nested
                  selected={selectedId === child.id}
                  selectedId={selectedId}
                  fieldRoleId={props.fieldRoleId}
                  onSelect={() => onSelectId?.(child.id)}
                  onSelectId={onSelectId}
                  onChange={(next) =>
                    onChange(sectionUpdateChild(s, child.id, next as SectionChild))
                  }
                  onRemove={() => onChange(sectionRemoveChild(s, child.id))}
                  onMove={(dir) => onChange(sectionMoveChild(s, child.id, dir))}
                  registerTextarea={registerTextarea}
                />
              ))}
              <AddChildMenu
                open={menuCol === i}
                onToggle={() => setMenuCol(menuCol === i ? null : i)}
                onAdd={(child) => addChild(i, child)}
                roleId={props.fieldRoleId || roles[0]?.id || ''}
              />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function AddChildMenu({
  open,
  onToggle,
  onAdd,
  roleId,
}: {
  open: boolean;
  onToggle: () => void;
  onAdd: (child: SectionChild) => void;
  roleId: string;
}) {
  return (
    <div className="relative" onMouseDown={(e) => e.stopPropagation()}>
      <button
        onClick={onToggle}
        aria-expanded={open}
        className="flex w-full items-center justify-center gap-1 rounded-md border border-dashed border-border/70 px-2 py-1 text-xs text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground"
      >
        <Plus className="size-3" aria-hidden="true" />
        Add
      </button>
      {open && (
        <div className="absolute left-0 top-full z-10 mt-1 w-44 rounded-md border border-border bg-card p-1 shadow-soft">
          {CHILD_KINDS.map(({ kind, label }) => (
            <ChildMenuItem
              key={kind}
              label={label}
              onClick={() => onAdd(newBlock(kind) as SectionChild)}
            />
          ))}
          <div className="my-1 h-px bg-border" />
          {(Object.keys(FIELD_LABEL) as FieldType[]).map((t) => (
            <ChildMenuItem
              key={t}
              label={FIELD_LABEL[t]}
              onClick={() => {
                const f = newBlock('field', roleId) as Extract<Block, { type: 'field' }>;
                onAdd({ ...f, fieldType: t, label: FIELD_LABEL[t] });
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function ChildMenuItem({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="block w-full rounded px-2 py-1 text-left text-xs hover:bg-accent"
    >
      {label}
    </button>
  );
}

function FieldBody({
  block,
  roles,
  onChange,
}: {
  block: Extract<Block, { type: 'field' }>;
  roles: RecipientRole[];
  onChange: (b: Block) => void;
}) {
  const role = roles.find((r) => r.id === block.roleId);
  const color = role?.color ?? '#6b7280';
  return (
    <div className="space-y-2 rounded-lg border-2 border-dashed p-2" style={{ borderColor: color }}>
      <div className="flex flex-wrap items-center gap-2">
        <span
          className="rounded px-1.5 py-0.5 text-xs font-medium text-white"
          style={{ backgroundColor: color }}
        >
          {fieldTypeLabel(block.fieldType)}
        </span>
        <select
          value={block.roleId}
          onChange={(e) => onChange({ ...block, roleId: e.target.value })}
          aria-label="Assign to recipient"
          className="h-7 rounded border border-input bg-transparent px-1 text-xs"
        >
          {roles.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </select>
        <Input
          value={block.label}
          onChange={(e) => onChange({ ...block, label: e.target.value })}
          placeholder="Label"
          className="h-7 flex-1 text-xs"
        />
        <label className="flex items-center gap-1 text-xs text-muted-foreground">
          <input
            type="checkbox"
            checked={block.required}
            onChange={(e) => onChange({ ...block, required: e.target.checked })}
          />
          Required
        </label>
      </div>
    </div>
  );
}
