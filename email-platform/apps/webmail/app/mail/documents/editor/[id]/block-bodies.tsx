'use client';

/**
 * The per-type block bodies rendered inside a BlockFrame, plus the theme→CSS mapping the canvas
 * shares. Heading/text edit through the mark-preserving RunEditor; sections render their columns
 * as nested drop zones with the same frame/grammar as the top level.
 */

import { useMemo, type CSSProperties } from 'react';
import { cn, Input } from '@email-platform/ui';
import { Columns2, Columns3, Minus, Plus, Square, Table as TableIcon } from 'lucide-react';
import type {
  Block,
  HeadingBlock,
  ImageBlock,
  Run,
  SectionBlock,
  TableBlock,
  TextBlock,
} from '@email-platform/doc-authoring/domain/blocks';
import { sectionSetColumns } from '@email-platform/doc-authoring/domain/blocks';
import type { DocumentTheme } from '@email-platform/doc-authoring/domain/theme';
import { DEFAULT_THEME } from '@email-platform/doc-authoring/domain/theme';
import {
  parseEditableText,
  runsToEditableText,
} from '@email-platform/doc-authoring/domain/variables';
import { updateAnywhere } from './block-ops';
import { BlockFrame, ToolbarButton, ToolbarDivider } from './block-frame';
import { useEditor } from './editor-context';
import { FieldView } from './field-view';
import { RunEditor } from './run-editor';
import { runsPreview } from './run-text';

// ── Theme → editor CSS ───────────────────────────────────────────────────────

const FONT_STACKS: Record<DocumentTheme['fontFamily'], string> = {
  helvetica: "'Helvetica Neue', Arial, ui-sans-serif, sans-serif",
  times: "Georgia, 'Times New Roman', serif",
  courier: "'Courier New', ui-monospace, monospace",
};

const HEADING_PX: Record<1 | 2 | 3, number> = { 1: 29, 2: 21, 3: 17 };

export function themeOf(theme: DocumentTheme | null): DocumentTheme {
  return theme ?? DEFAULT_THEME;
}

export function pageFontStyle(theme: DocumentTheme | null): CSSProperties {
  const t = themeOf(theme);
  return { fontFamily: FONT_STACKS[t.fontFamily], fontSize: `${Math.round(t.bodySize * 1.33)}px` };
}

function headingStyle(level: 1 | 2 | 3, theme: DocumentTheme | null): CSSProperties {
  const t = themeOf(theme);
  return {
    fontSize: `${Math.round(HEADING_PX[level] * t.headingScale)}px`,
    color: t.accentColor,
    fontWeight: 600,
    lineHeight: 1.25,
  };
}

// ── Dispatch ─────────────────────────────────────────────────────────────────

export function BlockView({
  block,
  index,
  nested,
}: {
  block: Block;
  index: number;
  nested?: boolean;
}) {
  const prefix =
    block.type === 'heading' ? (
      <HeadingPrefix block={block} />
    ) : block.type === 'table' ? (
      <TablePrefix block={block} />
    ) : block.type === 'section' ? (
      <SectionPrefix block={block} />
    ) : undefined;

  return (
    <BlockFrame block={block} index={index} nested={nested} toolbarPrefix={prefix}>
      <BlockBody block={block} />
    </BlockFrame>
  );
}

function BlockBody({ block }: { block: Block }) {
  switch (block.type) {
    case 'heading':
      return <HeadingBody block={block} />;
    case 'text':
      return <TextBody block={block} />;
    case 'image':
      return <ImageBody block={block} />;
    case 'table':
      return <TableBody block={block} />;
    case 'divider':
      return <hr className="my-2 border-border" />;
    case 'page-break':
      return (
        <div className="flex items-center gap-2 py-1 text-[10px] uppercase tracking-widest text-muted-foreground">
          <span className="h-px flex-1 border-t border-dashed border-border" />
          Page break
          <span className="h-px flex-1 border-t border-dashed border-border" />
        </div>
      );
    case 'section':
      return <SectionBody block={block} />;
    case 'field':
      return <FieldView block={block} />;
  }
}

/** Apply an update to one block wherever it lives (typing coalesces into one undo step). */
function useChangeBlock() {
  const { api } = useEditor();
  return (id: string, updater: (b: Block) => Block, coalesceKey?: string) =>
    api.apply((d) => ({ ...d, content: updateAnywhere(d.content, id, updater) }), coalesceKey);
}

// ── Heading / Text ───────────────────────────────────────────────────────────

function HeadingPrefix({ block }: { block: HeadingBlock }) {
  const change = useChangeBlock();
  return (
    <>
      {([1, 2, 3] as const).map((level) => (
        <ToolbarButton
          key={level}
          label={`Heading ${level}`}
          active={block.level === level}
          onClick={() => change(block.id, (b) => ({ ...(b as HeadingBlock), level }))}
        >
          H{level}
        </ToolbarButton>
      ))}
    </>
  );
}

function HeadingBody({ block }: { block: HeadingBlock }) {
  const { doc } = useEditor();
  const change = useChangeBlock();
  return (
    <div style={headingStyle(block.level, doc.theme)}>
      <RunEditor
        blockId={block.id}
        runs={block.runs}
        placeholder={`Heading ${block.level}`}
        onRunsChange={(runs: Run[]) =>
          change(block.id, (b) => ({ ...(b as HeadingBlock), runs }), `runs:${block.id}`)
        }
      />
    </div>
  );
}

function TextBody({ block }: { block: TextBlock }) {
  const change = useChangeBlock();
  return (
    <RunEditor
      blockId={block.id}
      runs={block.runs}
      placeholder="Type text, or drop blocks from the panel…"
      className="leading-relaxed"
      onRunsChange={(runs: Run[]) =>
        change(block.id, (b) => ({ ...(b as TextBlock), runs }), `runs:${block.id}`)
      }
    />
  );
}

// ── Image ────────────────────────────────────────────────────────────────────

function ImageBody({ block }: { block: ImageBlock }) {
  const change = useChangeBlock();
  const { readOnly, present } = useEditor();
  const onFile = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () =>
      change(block.id, (b) => ({ ...(b as ImageBlock), src: String(reader.result) }));
    reader.readAsDataURL(file);
  };
  if (block.src) {
    return (
      <div className="space-y-1.5">
        {/* Data-URL images — next/image adds nothing here. */}
        <img
          src={block.src}
          alt={block.alt}
          style={{ width: `${Math.round(block.width * 100)}%` }}
          className="rounded"
        />
        {!readOnly && !present && (
          <div className="flex items-center gap-2">
            <Input
              value={block.alt}
              onChange={(e) =>
                change(
                  block.id,
                  (b) => ({ ...(b as ImageBlock), alt: e.target.value }),
                  `alt:${block.id}`,
                )
              }
              placeholder="Alt text"
              className="h-7 flex-1 text-xs"
            />
            <input
              type="range"
              min={20}
              max={100}
              value={Math.round(block.width * 100)}
              onChange={(e) =>
                change(
                  block.id,
                  (b) => ({ ...(b as ImageBlock), width: Number(e.target.value) / 100 }),
                  `w:${block.id}`,
                )
              }
              aria-label="Image width"
            />
          </div>
        )}
      </div>
    );
  }
  if (present || readOnly) return null;
  return (
    <label className="flex h-28 cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-border text-sm text-muted-foreground transition-colors hover:border-primary/50">
      <input
        type="file"
        accept="image/png,image/jpeg"
        className="hidden"
        onChange={(e) => onFile(e.target.files?.[0])}
      />
      Click to upload an image
      <span className="text-[10px] uppercase tracking-wide">PNG · JPG (embedded in the PDF)</span>
    </label>
  );
}

// ── Table ────────────────────────────────────────────────────────────────────

function TablePrefix({ block }: { block: TableBlock }) {
  const change = useChangeBlock();
  const cols = block.rows[0]?.length ?? 0;
  const mutate = (fn: (b: TableBlock) => TableBlock) =>
    change(block.id, (b) => fn(b as TableBlock));
  return (
    <>
      <ToolbarButton
        label="Add row"
        onClick={() =>
          mutate((b) => ({
            ...b,
            rows: [...b.rows, Array.from({ length: cols }, () => [{ text: '' }])],
          }))
        }
      >
        <Plus className="size-3" aria-hidden="true" />R
      </ToolbarButton>
      <ToolbarButton
        label="Remove last row"
        onClick={() => mutate((b) => (b.rows.length > 1 ? { ...b, rows: b.rows.slice(0, -1) } : b))}
      >
        <Minus className="size-3" aria-hidden="true" />R
      </ToolbarButton>
      <ToolbarButton
        label="Add column"
        onClick={() =>
          mutate((b) => ({ ...b, rows: b.rows.map((row) => [...row, [{ text: '' }]]) }))
        }
      >
        <Plus className="size-3" aria-hidden="true" />C
      </ToolbarButton>
      <ToolbarButton
        label="Remove last column"
        onClick={() =>
          mutate((b) =>
            (b.rows[0]?.length ?? 0) > 1
              ? { ...b, rows: b.rows.map((row) => row.slice(0, -1)) }
              : b,
          )
        }
      >
        <Minus className="size-3" aria-hidden="true" />C
      </ToolbarButton>
      <ToolbarButton
        label="Toggle header row"
        active={block.header}
        onClick={() => mutate((b) => ({ ...b, header: !b.header }))}
      >
        <TableIcon className="size-3.5" aria-hidden="true" />
      </ToolbarButton>
    </>
  );
}

function TableBody({ block }: { block: TableBlock }) {
  const change = useChangeBlock();
  const { readOnly, present, display } = useEditor();
  const editable = !readOnly && !present;
  const setCell = (r: number, c: number, value: string) =>
    change(
      block.id,
      (b) => ({
        ...(b as TableBlock),
        rows: (b as TableBlock).rows.map((row, ri) =>
          row.map((cell, ci) => (ri === r && ci === c ? parseEditableText(value) : cell)),
        ),
      }),
      `cell:${block.id}:${r}:${c}`,
    );
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-sm">
        <tbody>
          {block.rows.map((row, r) => (
            <tr key={r}>
              {row.map((cell, c) => (
                <td
                  key={c}
                  className={cn(
                    'border border-border p-0',
                    block.header && r === 0 && 'bg-muted/60',
                  )}
                >
                  {editable ? (
                    <input
                      value={runsToEditableText(cell)}
                      onChange={(e) => setCell(r, c, e.target.value)}
                      aria-label={`Table cell ${r + 1}, ${c + 1}`}
                      className={cn(
                        'w-full bg-transparent px-2 py-1.5 outline-none',
                        block.header && r === 0 && 'font-semibold',
                      )}
                    />
                  ) : (
                    <span
                      className={cn(
                        'block px-2 py-1.5',
                        block.header && r === 0 && 'font-semibold',
                      )}
                    >
                      {runsPreview(cell, display)}
                    </span>
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ── Section (layout container) ───────────────────────────────────────────────

/** null = transparent; soft fills that keep text readable in the PDF too. */
const SECTION_BG_PRESETS: (string | null)[] = [
  null,
  '#f8fafc',
  '#eef2ff',
  '#fef3c7',
  '#dcfce7',
  '#e0f2fe',
];

const SECTION_BORDER_COLOR = '#cbd5e1';
const SECTION_PADDINGS = [8, 16, 24];

function SectionPrefix({ block }: { block: SectionBlock }) {
  const change = useChangeBlock();
  const mutate = (fn: (b: SectionBlock) => SectionBlock) =>
    change(block.id, (b) => fn(b as SectionBlock));
  const nextBg = () => {
    const at = SECTION_BG_PRESETS.indexOf(block.style.backgroundColor ?? null);
    const next = SECTION_BG_PRESETS[(at + 1) % SECTION_BG_PRESETS.length];
    mutate((b) => ({ ...b, style: { ...b.style, backgroundColor: next ?? undefined } }));
  };
  const nextPadding = () => {
    const at = SECTION_PADDINGS.indexOf(block.style.padding);
    const next = SECTION_PADDINGS[(at + 1) % SECTION_PADDINGS.length]!;
    mutate((b) => ({ ...b, style: { ...b.style, padding: next } }));
  };
  const icons = { 1: Square, 2: Columns2, 3: Columns3 } as const;
  return (
    <>
      {([1, 2, 3] as const).map((n) => {
        const Icon = icons[n];
        return (
          <ToolbarButton
            key={n}
            label={`${n} column${n > 1 ? 's' : ''}`}
            active={block.columns.length === n}
            onClick={() => mutate((b) => sectionSetColumns(b, n))}
          >
            <Icon className="size-3.5" aria-hidden="true" />
          </ToolbarButton>
        );
      })}
      <ToolbarDivider />
      <ToolbarButton label="Cycle background" onClick={nextBg}>
        <span
          className="size-3.5 rounded-full border border-zinc-500"
          style={{ backgroundColor: block.style.backgroundColor ?? 'transparent' }}
        />
      </ToolbarButton>
      <ToolbarButton
        label="Toggle border"
        active={Boolean(block.style.borderColor)}
        onClick={() =>
          mutate((b) => ({
            ...b,
            style: {
              ...b.style,
              borderColor: b.style.borderColor ? undefined : SECTION_BORDER_COLOR,
            },
          }))
        }
      >
        ▢
      </ToolbarButton>
      <ToolbarButton label={`Padding (${block.style.padding})`} onClick={nextPadding}>
        ⇱
      </ToolbarButton>
    </>
  );
}

/** Readable ink on a custom section fill (the PDF draws near-black ink on light fills). */
function inkFor(backgroundColor: string | undefined): string | undefined {
  const m = /^#?([0-9a-f]{6})$/i.exec(backgroundColor?.trim() ?? '');
  if (!m) return undefined;
  const n = parseInt(m[1]!, 16);
  const luminance =
    (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
  return luminance > 0.5 ? '#1f2430' : '#f8fafc';
}

function SectionBody({ block: s }: { block: SectionBlock }) {
  const { dropTarget, drag, present } = useEditor();
  const columnTarget = useMemo(
    () =>
      drag?.active && dropTarget?.kind === 'column' && dropTarget.sectionId === s.id
        ? dropTarget
        : null,
    [drag, dropTarget, s.id],
  );

  return (
    <div
      className="rounded-lg"
      style={{
        backgroundColor: s.style.backgroundColor,
        border: s.style.borderColor ? `1px solid ${s.style.borderColor}` : undefined,
        padding: Math.max(4, s.style.padding),
        color: inkFor(s.style.backgroundColor),
      }}
    >
      <div
        className="grid gap-3"
        style={{ gridTemplateColumns: `repeat(${s.columns.length}, minmax(0, 1fr))` }}
      >
        {s.columns.map((column, colIndex) => (
          <div
            key={colIndex}
            data-col-drop=""
            data-section-id={s.id}
            data-col={colIndex}
            className="min-w-0 space-y-0.5 pl-4"
          >
            {column.length === 0 && !present && (
              <div
                className={cn(
                  'rounded-md border border-dashed px-2 py-4 text-center text-xs text-muted-foreground',
                  columnTarget?.col === colIndex
                    ? 'border-primary bg-primary/5'
                    : 'border-border/70',
                )}
              >
                Drop blocks here
              </div>
            )}
            {column.map((child, childIndex) => (
              <div key={child.id} className="relative">
                {columnTarget?.col === colIndex && columnTarget.index === childIndex && (
                  <span className="pointer-events-none absolute -top-[2px] left-0 right-0 z-10 h-[3px] rounded bg-primary" />
                )}
                <BlockView block={child} index={-1} nested />
              </div>
            ))}
            {columnTarget?.col === colIndex &&
              columnTarget.index === column.length &&
              column.length > 0 && (
                <span className="pointer-events-none block h-[3px] rounded bg-primary" />
              )}
          </div>
        ))}
      </div>
    </div>
  );
}
