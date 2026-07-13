'use client';

import { Button, Input, cn } from '@email-platform/ui';
import { ArrowDown, ArrowUp, GripVertical, Trash2 } from 'lucide-react';
// Pure domain only — subpath imports keep react-pdf / node:fs out of the client bundle.
import type {
  Block,
  FieldType,
  HeadingBlock,
  ImageBlock,
  Run,
  TableBlock,
  TextBlock,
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

export function fieldTypeLabel(t: FieldType): string {
  return FIELD_LABEL[t];
}

interface BlockEditorProps {
  block: Block;
  roles: RecipientRole[];
  selected: boolean;
  onSelect: () => void;
  onChange: (next: Block) => void;
  onRemove: () => void;
  onMove: (dir: -1 | 1) => void;
  registerTextarea: (el: HTMLTextAreaElement | null) => void;
}

export function BlockEditor(props: BlockEditorProps) {
  const { selected } = props;
  return (
    <div
      onMouseDown={props.onSelect}
      className={cn(
        'group relative rounded-lg border px-3 py-2 transition-colors',
        selected ? 'border-primary/60 bg-primary/[0.03]' : 'border-transparent hover:border-border',
      )}
    >
      <div
        className={cn(
          'absolute -left-9 top-1 flex flex-col items-center gap-0.5 opacity-0 transition-opacity',
          selected ? 'opacity-100' : 'group-hover:opacity-100',
        )}
      >
        <GripVertical className="size-4 text-muted-foreground" aria-hidden="true" />
      </div>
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

function BlockBody({ block, roles, onChange, registerTextarea }: BlockEditorProps) {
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
      ref={(el) => {
        grow(el);
        registerTextarea?.(el);
      }}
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
  registerTextarea: (el: HTMLTextAreaElement | null) => void;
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
        registerTextarea={registerTextarea}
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
  registerTextarea: (el: HTMLTextAreaElement | null) => void;
}) {
  return (
    <AutoTextarea
      value={runsToEditableText(block.runs)}
      onChange={(v) => onChange({ ...block, runs: parseEditableText(v) })}
      registerTextarea={registerTextarea}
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
