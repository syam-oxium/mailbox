'use client';

/**
 * The paged canvas: white A4-proportioned sheets on the grey workspace, split at every explicit
 * page break. Page-break blocks render between sheets (selectable and draggable like any block).
 * The whole area is one drop scope — dropping past the last block appends to the document.
 */

import { Fragment, useMemo } from 'react';
import { cn } from '@email-platform/ui';
import type { Block } from '@email-platform/doc-authoring/domain/blocks';
import { BlockView, pageFontStyle } from './block-bodies';
import { useEditor } from './editor-context';

interface IndexedBlock {
  block: Block;
  index: number;
}

interface PageGroup {
  blocks: IndexedBlock[];
  /** The page-break block that ended this page, if any. */
  breakBlock: IndexedBlock | null;
}

function groupPages(content: Block[]): PageGroup[] {
  const groups: PageGroup[] = [{ blocks: [], breakBlock: null }];
  content.forEach((block, index) => {
    if (block.type === 'page-break') {
      groups[groups.length - 1]!.breakBlock = { block, index };
      groups.push({ blocks: [], breakBlock: null });
    } else {
      groups[groups.length - 1]!.blocks.push({ block, index });
    }
  });
  return groups;
}

export function Canvas() {
  const { doc, drag, dropTarget, select, present, readOnly } = useEditor();
  const pages = useMemo(() => groupPages(doc.content), [doc.content]);
  const endLine =
    drag?.active && dropTarget?.kind === 'top' && dropTarget.index === doc.content.length;
  const empty = doc.content.length === 0;

  return (
    <div
      data-canvas=""
      className="flex-1 overflow-auto scrollbar-soft bg-muted/50 px-6 py-6"
      onMouseDown={() => select(null)}
    >
      <div className="mx-auto flex w-full max-w-[860px] flex-col gap-5 pb-24" style={pageFontStyle(doc.theme)}>
        {empty ? (
          <PageSheet pageNumber={1} pageCount={1}>
            <div
              className={cn(
                'flex h-full min-h-[420px] flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed text-center',
                drag?.active ? 'border-primary bg-primary/5' : 'border-border/70',
              )}
            >
              <p className="text-sm font-medium text-foreground">
                {readOnly ? 'This document is empty.' : 'Start building your document'}
              </p>
              {!readOnly && !present && (
                <p className="max-w-xs text-xs text-muted-foreground">
                  Drag blocks and fillable fields from the panel on the right, or click a tile to
                  insert it here.
                </p>
              )}
            </div>
          </PageSheet>
        ) : (
          pages.map((page, p) => (
            <Fragment key={p}>
              <PageSheet pageNumber={p + 1} pageCount={pages.length}>
                <div className="space-y-0.5 pl-6 pr-2">
                  {page.blocks.map(({ block, index }) => (
                    <BlockView key={block.id} block={block} index={index} />
                  ))}
                  {/* Append-at-end indicator (only meaningful on the last page). */}
                  {p === pages.length - 1 && endLine && (
                    <span className="block h-[3px] rounded bg-primary" />
                  )}
                  {page.blocks.length === 0 && !present && (
                    <div
                      className={cn(
                        'rounded-md border border-dashed px-3 py-8 text-center text-xs text-muted-foreground',
                        drag?.active ? 'border-primary bg-primary/5' : 'border-border/60',
                      )}
                    >
                      Empty page — drop blocks here
                    </div>
                  )}
                </div>
              </PageSheet>
              {page.breakBlock && !present && (
                <div className="mx-auto w-full max-w-[560px]">
                  <BlockView
                    block={page.breakBlock.block}
                    index={page.breakBlock.index}
                  />
                </div>
              )}
            </Fragment>
          ))
        )}
      </div>
    </div>
  );
}

function PageSheet({
  pageNumber,
  pageCount,
  children,
}: {
  pageNumber: number;
  pageCount: number;
  children: React.ReactNode;
}) {
  return (
    <section aria-label={`Page ${pageNumber}`} className="relative">
      <div className="min-h-[1123px] rounded-sm border border-border/70 bg-card px-10 py-12 shadow-soft">
        {children}
      </div>
      <p className="mt-1.5 text-center text-[10px] uppercase tracking-widest text-muted-foreground/70">
        Page {pageNumber} of {pageCount}
      </p>
    </section>
  );
}
