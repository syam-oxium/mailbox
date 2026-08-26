/**
 * Run[] ↔ editable-DOM serialization for the block editor's rich text surface.
 *
 * The model side is the domain's `Run` union (styled text spans + variable references). The DOM
 * side is a contentEditable whose HTML we fully control: marks render as nested <b>/<i>/<u> (the
 * same tags execCommand produces, so round-trips stay lossless) and variables render as
 * non-editable chip <span data-var="Name"> elements. Parsing walks a minimal structural node
 * shape so it stays pure and unit-testable without a browser DOM.
 */

import { isVariableRun, type Run } from '@email-platform/doc-authoring/domain/blocks';
import type {
  VariableDef,
  VariableValues,
} from '@email-platform/doc-authoring/domain/variables';

// ── Runs → HTML ──────────────────────────────────────────────────────────────

const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
};

export function escapeHtml(text: string): string {
  return text.replace(/[&<>"]/g, (ch) => HTML_ESCAPES[ch] ?? ch);
}

export interface VariableDisplay {
  values: VariableValues;
  defs: VariableDef[];
}

/** Chip label: bound value → sample → bracketed name (mirrors the renderer's resolution). */
export function variableChipText(name: string, display: VariableDisplay): string {
  const bound = display.values[name];
  if (bound !== undefined && bound !== '') return bound;
  const def = display.defs.find((d) => d.name === name);
  if (def?.sample) return def.sample;
  return `[${name}]`;
}

function chipHtml(name: string, display: VariableDisplay): string {
  const resolved = variableChipText(name, display);
  const isBound = resolved !== `[${name}]`;
  return (
    `<span data-var="${escapeHtml(name)}" contenteditable="false" ` +
    `class="doc-var${isBound ? ' doc-var--bound' : ''}" title="${escapeHtml(name)}">` +
    `${escapeHtml(resolved)}</span>`
  );
}

function textHtml(run: Extract<Run, { text: string }>): string {
  let html = escapeHtml(run.text).replace(/\n/g, '<br>');
  if (run.underline) html = `<u>${html}</u>`;
  if (run.italic) html = `<i>${html}</i>`;
  if (run.bold) html = `<b>${html}</b>`;
  return html;
}

/** Full innerHTML for a run list (empty list → empty string so the placeholder can show). */
export function runsToHtml(runs: Run[], display: VariableDisplay): string {
  return runs
    .map((run) => (isVariableRun(run) ? chipHtml(run.variable, display) : textHtml(run)))
    .join('');
}

// ── DOM → Runs ───────────────────────────────────────────────────────────────

/** Minimal structural view of a DOM node — keeps the parser pure and testable. */
export interface NodeLike {
  nodeType: number;
  nodeName: string;
  nodeValue?: string | null;
  childNodes: ArrayLike<NodeLike>;
  getAttribute?: (name: string) => string | null;
}

const TEXT_NODE = 3;
const ELEMENT_NODE = 1;

interface Marks {
  bold: boolean;
  italic: boolean;
  underline: boolean;
}

const BLOCK_TAGS = new Set(['DIV', 'P']);

function marksOf(node: NodeLike, marks: Marks): Marks {
  const tag = node.nodeName.toUpperCase();
  const style = node.getAttribute?.('style') ?? '';
  return {
    bold:
      marks.bold ||
      tag === 'B' ||
      tag === 'STRONG' ||
      /font-weight:\s*(bold|[6-9]00)/i.test(style),
    italic: marks.italic || tag === 'I' || tag === 'EM' || /font-style:\s*italic/i.test(style),
    underline: marks.underline || tag === 'U' || /text-decoration:[^;]*underline/i.test(style),
  };
}

interface ParseState {
  runs: Run[];
  /** A pending newline emitted by a closed block element, applied before the next content. */
  pendingBreak: boolean;
}

function pushText(state: ParseState, text: string, marks: Marks): void {
  if (!text) return;
  const last = state.runs[state.runs.length - 1];
  if (
    last &&
    !isVariableRun(last) &&
    (last.bold ?? false) === marks.bold &&
    (last.italic ?? false) === marks.italic &&
    (last.underline ?? false) === marks.underline
  ) {
    state.runs[state.runs.length - 1] = { ...last, text: last.text + text };
    return;
  }
  const run: Run = { text };
  if (marks.bold) (run as { bold?: boolean }).bold = true;
  if (marks.italic) (run as { italic?: boolean }).italic = true;
  if (marks.underline) (run as { underline?: boolean }).underline = true;
  state.runs.push(run);
}

function flushBreak(state: ParseState, marks: Marks): void {
  if (!state.pendingBreak) return;
  state.pendingBreak = false;
  pushText(state, '\n', marks);
}

function walk(node: NodeLike, marks: Marks, state: ParseState): void {
  if (node.nodeType === TEXT_NODE) {
    const raw = node.nodeValue ?? '';
    if (raw.length === 0) return;
    flushBreak(state, marks);
    // Collapse the DOM's insignificant newlines; real breaks arrive as <br>/<div>.
    pushText(state, raw.replace(/\n/g, ' '), marks);
    return;
  }
  if (node.nodeType !== ELEMENT_NODE) return;
  const tag = node.nodeName.toUpperCase();
  if (tag === 'BR') {
    state.pendingBreak = false;
    pushText(state, '\n', marks);
    return;
  }
  const varName = node.getAttribute?.('data-var');
  if (varName) {
    flushBreak(state, marks);
    state.runs.push({ variable: varName });
    return;
  }
  const isBlock = BLOCK_TAGS.has(tag);
  if (isBlock && state.runs.length > 0) state.pendingBreak = true;
  const next = marksOf(node, marks);
  const children = node.childNodes;
  for (let i = 0; i < children.length; i++) walk(children[i]!, next, state);
  if (isBlock) state.pendingBreak = true;
}

/**
 * Parse an edited contentEditable subtree back into runs. Adjacent same-mark text merges; block
 * element boundaries and <br> become '\n'; chip spans become variable runs regardless of what
 * the browser nested them inside. An empty tree parses to [] (caller may normalise).
 */
export function domToRuns(root: NodeLike): Run[] {
  const state: ParseState = { runs: [], pendingBreak: false };
  const children = root.childNodes;
  for (let i = 0; i < children.length; i++) walk(children[i]!, { bold: false, italic: false, underline: false }, state);
  // A trailing pendingBreak is layout noise (the browser's closing div), not content.
  return state.runs;
}

/** Structural equality for change detection (marks normalised: absent === false). */
export function runsEqual(a: Run[], b: Run[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const x = a[i]!;
    const y = b[i]!;
    const xVar = isVariableRun(x);
    const yVar = isVariableRun(y);
    if (xVar !== yVar) return false;
    if (xVar && yVar) {
      if (x.variable !== y.variable) return false;
      continue;
    }
    if (xVar || yVar) return false;
    const xt = x as Extract<Run, { text: string }>;
    const yt = y as Extract<Run, { text: string }>;
    if (
      xt.text !== yt.text ||
      (xt.bold ?? false) !== (yt.bold ?? false) ||
      (xt.italic ?? false) !== (yt.italic ?? false) ||
      (xt.underline ?? false) !== (yt.underline ?? false)
    )
      return false;
  }
  return true;
}

/** Plain text of runs (variables as chips' resolved text) — used by previews. */
export function runsPreview(runs: Run[], display: VariableDisplay): string {
  return runs
    .map((r) => (isVariableRun(r) ? variableChipText(r.variable, display) : r.text))
    .join('');
}
