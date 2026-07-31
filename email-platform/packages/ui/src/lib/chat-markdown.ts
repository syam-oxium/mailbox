/**
 * A deliberately tiny, dependency-free transformer for the markdown the chat composer emits: five
 * inline marks plus the line-anchored block commands the "/" slash menu writes. It is NOT a general
 * markdown parser — it recognises exactly the syntax the composer produces and nothing else, which
 * keeps the output surface small and auditable.
 *
 * Safety posture (defence in depth):
 *  1. The raw string is HTML-escaped FIRST, so any `<`, `>`, `&`, `"` a user typed becomes inert
 *     text — user input is never interpreted as markup.
 *  2. The marks are then applied to the escaped text, emitting a fixed, closed set of tags
 *     (inline: `<strong>`, `<em>`, `<s>`, `<code>`, `<a href>`; blocks: `<h1>`–`<h3>`, `<ul>/<ol>/
 *     <li>`, `<blockquote>`, `<hr>`, `<pre><code>`), with link URLs run through a scheme guard.
 *  3. The caller (`sendChatMessage` at the server-action boundary) still runs the result through
 *     `sanitizeEmailHtml`, and `message-row` re-sanitises on render. This transformer never has to be
 *     the sole trust boundary; it only has to be conservative.
 *
 * Inline syntax (chosen so it round-trips through a plain `<textarea>` and is easy to type):
 *   *bold*        -> <strong>bold</strong>
 *   _italic_      -> <em>italic</em>
 *   ~strike~      -> <s>strike</s>
 *   `code`        -> <code>code</code>   (contents are NOT re-scanned for other marks)
 *   [text](url)   -> <a href="url">text</a>  (url validated; unsafe schemes drop the link)
 *
 * Block syntax (each anchored to the start of a line; inline marks still apply inside):
 *   # H / ## H / ### H  -> <h1>–<h3>
 *   - item / * item     -> <ul><li>  (consecutive lines group into one list)
 *   1. item             -> <ol><li>  (the run must START at "1." so prose like "2. see item"
 *                          stays literal — the renderer always numbers from 1)
 *   > quote             -> <blockquote> (consecutive lines group; inner newlines become <br>)
 *   ---                 -> <hr>  (a line of three or more hyphens, nothing else)
 *   ``` … ```           -> <pre><code> (fenced; contents are literal — no inline marks)
 */

/** HTML-escape a raw string so user-typed markup is rendered as inert text, never executed. */
export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Reject dangerous link schemes. Mirrors `sanitizeEmailHtml`'s `isSafeUrl`: `javascript:`/`vbscript:`
 * and non-image `data:` are blocked; http/https/mailto/relative are allowed. Control chars are
 * stripped and the value lower-cased first so obfuscated schemes (`java\tscript:`) cannot slip past.
 */
export function isSafeLinkUrl(value: string): boolean {
  const normalized = Array.from(value.trim().toLowerCase())
    .filter((ch) => ch.charCodeAt(0) > 0x1f)
    .join('');
  if (normalized.startsWith('javascript:') || normalized.startsWith('vbscript:')) return false;
  if (normalized.startsWith('data:')) return false;
  return true;
}

/** Line-anchored block markers (tested against the RAW composer text, before escaping). */
const BLOCK_HEADING_RE = /^#{1,3} \S/m;
const BLOCK_BULLET_RE = /^[-*] \S/m;
const BLOCK_NUMBERED_RE = /^1[.)] \S/m;
const BLOCK_QUOTE_RE = /^> ?\S/m;
const BLOCK_DIVIDER_RE = /^-{3,}\s*$/m;
const BLOCK_FENCE_RE = /^```[a-zA-Z0-9+#-]*\s*$/m;

/**
 * Whether a string contains any composer mark — the five inline marks or a block marker. Cheap
 * heuristic used by the action layer to decide whether a body is worth transforming — a body with no
 * markers stays plain text.
 */
export function hasChatMarkdown(input: string): boolean {
  return (
    new RegExp(BOLD_SRC).test(input) ||
    new RegExp(ITALIC_SRC).test(input) ||
    new RegExp(STRIKE_SRC).test(input) ||
    /`[^`\n]+`/.test(input) ||
    /\[[^\]\n]+\]\([^)\s]+\)/.test(input) ||
    BLOCK_HEADING_RE.test(input) ||
    BLOCK_BULLET_RE.test(input) ||
    BLOCK_NUMBERED_RE.test(input) ||
    BLOCK_QUOTE_RE.test(input) ||
    BLOCK_DIVIDER_RE.test(input) ||
    BLOCK_FENCE_RE.test(input)
  );
}

/**
 * Emphasis-mark patterns with Slack-style "flanking" rules so a marker only formats when it hugs a
 * word: the opening delimiter must NOT be preceded by an alphanumeric or the same delimiter and the
 * content must start non-space; the closing delimiter must follow non-space and NOT be followed by an
 * alphanumeric or the same delimiter. This is what makes typed `*bold*` format while `2 * 3 * 4`,
 * `snake_case_var`, and `my_file.txt` stay literal. Kept as SOURCE strings (not shared /g regexes) so
 * `hasChatMarkdown`'s `.test()` and `applyMarks`' `.exec()` loop never trip over a shared `lastIndex`.
 */
const BOLD_SRC = '(?<![A-Za-z0-9*])\\*(?=\\S)([^*\\n]+?)(?<=\\S)\\*(?![A-Za-z0-9*])';
const ITALIC_SRC = '(?<![A-Za-z0-9_])_(?=\\S)([^_\\n]+?)(?<=\\S)_(?![A-Za-z0-9_])';
const STRIKE_SRC = '(?<![A-Za-z0-9~])~(?=\\S)([^~\\n]+?)(?<=\\S)~(?![A-Za-z0-9~])';

/** One matched span the transformer replaces, tracked by its start/end in the ESCAPED string. */
interface Span {
  start: number;
  end: number;
  html: string;
}

/**
 * Apply the emphasis marks (`*`/`_`/`~`) and inline code, plus links, over the already-escaped text.
 * Code spans are resolved first and their interiors are NOT re-scanned, so `` `a*b*c` `` renders the
 * asterisks literally. The remaining marks are single-level (no nesting) which is all the toolbar
 * produces; a stray unmatched marker is left as literal text.
 */
function applyMarks(escaped: string): string {
  const spans: Span[] = [];
  const taken: boolean[] = new Array(escaped.length).fill(false);

  const claim = (re: RegExp, render: (inner: string, whole: RegExpExecArray) => string): void => {
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(escaped)) !== null) {
      const start = m.index;
      const end = start + m[0].length;
      // Skip any match that overlaps a region already claimed by a higher-precedence mark.
      let overlaps = false;
      for (let i = start; i < end; i += 1) {
        if (taken[i]) {
          overlaps = true;
          break;
        }
      }
      if (overlaps) continue;
      for (let i = start; i < end; i += 1) taken[i] = true;
      spans.push({ start, end, html: render(m[1] ?? '', m) });
    }
  };

  // Precedence: links and code first (their delimiters shouldn't be re-interpreted), then emphasis.
  claim(/\[([^\]\n]+)\]\(([^)\s]+)\)/g, (text, whole) => {
    const rawUrl = whole[2] ?? '';
    // The URL was HTML-escaped upstream; unescape `&amp;` for the scheme check, then re-escape for
    // the attribute. Only the scheme matters for safety and `&` is the only meaningful case here.
    const forCheck = rawUrl.replace(/&amp;/g, '&');
    if (!isSafeLinkUrl(forCheck)) return `[${text}](${rawUrl})`; // unsafe -> leave literal, no link
    return `<a href="${rawUrl}">${text}</a>`;
  });
  claim(/`([^`\n]+)`/g, (inner) => `<code>${inner}</code>`);
  claim(new RegExp(BOLD_SRC, 'g'), (inner) => `<strong>${inner}</strong>`);
  claim(new RegExp(ITALIC_SRC, 'g'), (inner) => `<em>${inner}</em>`);
  claim(new RegExp(STRIKE_SRC, 'g'), (inner) => `<s>${inner}</s>`);

  if (spans.length === 0) return escaped;
  spans.sort((a, b) => a.start - b.start);
  let out = '';
  let cursor = 0;
  for (const span of spans) {
    out += escaped.slice(cursor, span.start) + span.html;
    cursor = span.end;
  }
  out += escaped.slice(cursor);
  return out;
}

/** One parsed block of ESCAPED lines, grouped by kind before rendering. */
interface Block {
  kind: 'plain' | 'h1' | 'h2' | 'h3' | 'ul' | 'ol' | 'quote' | 'hr' | 'fence';
  lines: string[];
}

/**
 * Group the escaped lines into blocks. Line matching happens on the ESCAPED text, so the quote
 * marker is `&gt;` here (raw `>` was escaped upstream). Consecutive bullet / numbered / quote lines
 * merge into one block; a numbered run only starts at `1.`/`1)` so prose like "2. see item" stays
 * literal. An unclosed fence swallows the rest of the message (standard markdown behaviour).
 */
function parseBlocks(lines: string[]): Block[] {
  const blocks: Block[] = [];
  const last = (): Block | undefined => blocks[blocks.length - 1];
  const push = (kind: Block['kind'], line: string): void => {
    blocks.push({ kind, lines: [line] });
  };

  let inFence = false;
  for (const line of lines) {
    if (inFence) {
      if (/^```\s*$/.test(line)) inFence = false;
      else last()!.lines.push(line);
      continue;
    }
    if (/^```[a-zA-Z0-9+#-]*\s*$/.test(line)) {
      inFence = true;
      blocks.push({ kind: 'fence', lines: [] });
      continue;
    }
    const heading = /^(#{1,3}) (\S.*)$/.exec(line);
    if (heading) {
      push(`h${heading[1]!.length}` as Block['kind'], heading[2]!);
      continue;
    }
    const bullet = /^[-*] (.*)$/.exec(line);
    // A lone `- ` prefix with no content is left literal, matching the heading rule above.
    if (bullet && bullet[1]!.trim() !== '') {
      if (last()?.kind === 'ul') last()!.lines.push(bullet[1]!);
      else push('ul', bullet[1]!);
      continue;
    }
    const numbered = /^(\d{1,3})[.)] (\S.*)$/.exec(line);
    if (numbered && (last()?.kind === 'ol' || numbered[1] === '1')) {
      if (last()?.kind === 'ol') last()!.lines.push(numbered[2]!);
      else push('ol', numbered[2]!);
      continue;
    }
    const quote = /^&gt; ?(.*)$/.exec(line);
    if (quote) {
      if (last()?.kind === 'quote') last()!.lines.push(quote[1]!);
      else push('quote', quote[1]!);
      continue;
    }
    if (/^-{3,}\s*$/.test(line)) {
      blocks.push({ kind: 'hr', lines: [] });
      continue;
    }
    if (last()?.kind === 'plain') last()!.lines.push(line);
    else push('plain', line);
  }
  return blocks;
}

/** Render one parsed block to HTML; `inline` is the shared inline-mark pass over escaped text. */
function renderBlock(block: Block, inline: (text: string) => string): string {
  switch (block.kind) {
    case 'plain': {
      // Exactly the legacy behaviour for a run of plain lines: inline marks, newlines -> <br>.
      // A run that is only empty lines keeps its breaks so blank lines between blocks survive.
      const joined = block.lines.join('\n');
      if (joined.trim() === '') return '<br>'.repeat(Math.max(0, block.lines.length - 1));
      return inline(joined).replace(/\n/g, '<br>');
    }
    case 'h1':
    case 'h2':
    case 'h3':
      return `<${block.kind}>${inline(block.lines[0] ?? '')}</${block.kind}>`;
    case 'ul':
    case 'ol': {
      const items = block.lines.map((l) => `<li>${inline(l)}</li>`).join('');
      return `<${block.kind}>${items}</${block.kind}>`;
    }
    case 'quote':
      return `<blockquote>${block.lines.map(inline).join('<br>')}</blockquote>`;
    case 'hr':
      return '<hr>';
    case 'fence':
      // Fence contents are literal: already escaped, never re-scanned for marks; `<pre>` keeps `\n`.
      return `<pre><code>${block.lines.join('\n')}</code></pre>`;
  }
}

/**
 * Transform the composer's markdown-ish string into safe HTML: a line-based block pass (headings,
 * lists, quotes, dividers, fences) with the five inline marks applied inside each block. Newlines in
 * plain runs become `<br>` so multi-line messages preserve their shape (the plain-text path uses CSS
 * `whitespace-pre-wrap`; the HTML path needs explicit breaks). The result is still passed through
 * `sanitizeEmailHtml` at the boundary — this function is conservative, not the sole trust boundary.
 */
export function chatMarkdownToHtml(input: string): string {
  if (!input) return '';
  const escaped = escapeHtml(input);
  const blocks = parseBlocks(escaped.split(/\r?\n/));
  // Single plain block (no block syntax) — identical output to the legacy inline-only transformer.
  return blocks.map((b) => renderBlock(b, applyMarks)).join('');
}

/**
 * Reverse of {@link chatMarkdownToHtml}: turn a stored (sanitized) HTML body back into the
 * composer's markdown source. Used to SEED the inline-edit textarea for a formatted message so
 * editing round-trips (edit markdown → re-transform on save) instead of exposing raw tags.
 *
 * Order matters: block tags are reversed first (each emitting `\n`-separated lines, so adjacent
 * blocks land on their own lines), then inline tags (link tags may carry sanitizer-added attributes
 * like `rel`/`target`, so the opener is matched loosely), residual tags are stripped, and entities
 * are unescaped LAST so any escaped `<`/`&` inside the text is restored to literal characters — the
 * inverse of the escape-first forward pass. Block boundaries are emitted as a NUL placeholder
 * (never present in sanitized HTML) and each placeholder run collapses to ONE `\n` at the end — so
 * adjacent blocks land on their own lines while real `<br>`-derived newlines are never collapsed,
 * and the round-trip is exact.
 */
export function chatHtmlToMarkdown(html: string): string {
  if (!html) return '';
  const B = '\u0000'; // block-boundary placeholder; a run of these becomes exactly one newline
  const withBlocks = html
    // Fences first so nothing inside a code block is re-interpreted by the later passes.
    .replace(/<pre>\s*<code>([\s\S]*?)<\/code>\s*<\/pre>/gi, (_m, inner: string) => {
      return `${B}\`\`\`\n${inner}\n\`\`\`${B}`;
    })
    .replace(/<h1>([\s\S]*?)<\/h1>/gi, `${B}# $1${B}`)
    .replace(/<h2>([\s\S]*?)<\/h2>/gi, `${B}## $1${B}`)
    .replace(/<h3>([\s\S]*?)<\/h3>/gi, `${B}### $1${B}`)
    .replace(/<ul>([\s\S]*?)<\/ul>/gi, (_m, inner: string) => {
      const items = [...inner.matchAll(/<li>([\s\S]*?)<\/li>/gi)].map((li) => `- ${li[1]}`);
      return `${B}${items.join('\n')}${B}`;
    })
    .replace(/<ol>([\s\S]*?)<\/ol>/gi, (_m, inner: string) => {
      const items = [...inner.matchAll(/<li>([\s\S]*?)<\/li>/gi)].map(
        (li, i) => `${i + 1}. ${li[1]}`,
      );
      return `${B}${items.join('\n')}${B}`;
    })
    .replace(/<blockquote>([\s\S]*?)<\/blockquote>/gi, (_m, inner: string) => {
      const lines = inner.split(/<br\s*\/?>/gi).map((l) => `> ${l}`);
      return `${B}${lines.join('\n')}${B}`;
    })
    .replace(/<hr\s*\/?>/gi, `${B}---${B}`);
  const withMarks = withBlocks
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<strong>([\s\S]*?)<\/strong>/gi, '*$1*')
    .replace(/<em>([\s\S]*?)<\/em>/gi, '_$1_')
    .replace(/<s>([\s\S]*?)<\/s>/gi, '~$1~')
    .replace(/<code>([\s\S]*?)<\/code>/gi, '`$1`')
    .replace(/<a\b[^>]*?href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, '[$2]($1)')
    .replace(/<[^>]+>/g, '');
  return (
    withMarks
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&amp;/g, '&')
      // Each block-boundary run (with any adjacent real newlines kept) becomes one line break;
      // outer padding is trimmed so a message that is a single block seeds without padding.
      // The NUL control char is the DELIBERATE boundary placeholder (never present in sanitized
      // HTML), so matching it here is the whole point — not an accidental control character.
      // eslint-disable-next-line no-control-regex
      .replace(/\u0000+/g, '\n')
      .replace(/^\n+/, '')
      .replace(/\n+$/, '')
  );
}
