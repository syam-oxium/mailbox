/**
 * SYS-DAU-008 — Content library. A library item is a named, reusable bundle of blocks a user
 * saves from a document and inserts into any other. Content moves BY VALUE in both directions:
 * saving deep-copies the source document's blocks and the editor re-mints every id on insert, so
 * an item never aliases live document state. Pure — no IO, no framework.
 */

import { ValidationError } from '@email-platform/domain-core/errors';
import { flattenBlocks, runsToPlainText, type Block, type BlockDocument } from './blocks';

export interface LibraryItem {
  id: string;
  ownerId: string;
  name: string;
  /** Blocks copied BY VALUE (ids re-minted on insert, not here). */
  content: BlockDocument;
  /** Plain-text preview of the first blocks, for cards. */
  preview: string;
  createdAt: string;
  updatedAt: string;
}

export const MAX_ITEM_NAME_LENGTH = 120;
export const MAX_PREVIEW_LENGTH = 160;

export function assertItemName(name: string): string {
  const clean = name.trim();
  if (!clean) throw new ValidationError('a library item needs a name');
  if (clean.length > MAX_ITEM_NAME_LENGTH) {
    throw new ValidationError(
      `a library item name must be at most ${MAX_ITEM_NAME_LENGTH} characters`,
    );
  }
  return clean;
}

/** The card text a single block contributes ('' for blocks with nothing to show). */
function blockText(block: Block): string {
  if (block.type === 'heading' || block.type === 'text') return runsToPlainText(block.runs).trim();
  if (block.type === 'table') {
    return block.rows
      .map((row) => row.map((cell) => runsToPlainText(cell)).join(' '))
      .join(' ')
      .trim();
  }
  return '';
}

/** Plain-text preview of the first text-bearing blocks, capped at MAX_PREVIEW_LENGTH chars. */
export function itemPreview(content: BlockDocument): string {
  const parts: string[] = [];
  let length = 0;
  for (const block of flattenBlocks(content)) {
    const text = blockText(block);
    if (!text) continue;
    parts.push(text);
    length += text.length;
    if (length >= MAX_PREVIEW_LENGTH) break;
  }
  return parts.join(' · ').slice(0, MAX_PREVIEW_LENGTH);
}
