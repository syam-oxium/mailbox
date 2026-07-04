/**
 * A deliberately tiny, dependency-free transformer for the FIVE inline marks the chat composer
 * emits: bold, italic, strikethrough, inline code, and links. It is NOT a general markdown parser —
 * it recognises exactly the syntax the composer's toolbar writes and nothing else, which keeps the
 * output surface small and auditable.
 *
 * Safety posture (defence in depth):
 *  1. The raw string is HTML-escaped FIRST, so any `<`, `>`, `&`, `"` a user typed becomes inert
 *     text — user input is never interpreted as markup.
 *  2. The five marks are then applied to the escaped text, emitting a fixed, closed set of tags
 *     (`<strong>`, `<em>`, `<s>`, `<code>`, `<a href>`), with link URLs run through a scheme guard.
 *  3. The caller (`sendChatMessage` at the server-action boundary) still runs the result through
 *     `sanitizeEmailHtml`, and `message-row` re-sanitises on render. This transformer never has to be
 *     the sole trust boundary; it only has to be conservative.
 *
 * The marker syntax (chosen so it round-trips through a plain `<textarea>` and is easy to type):
 *   *bold*        -> <strong>bold</strong>
 *   _italic_      -> <em>italic</em>
 *   ~strike~      -> <s>strike</s>
 *   `code`        -> <code>code</code>   (contents are NOT re-scanned for other marks)
 *   [text](url)   -> <a href="url">text</a>  (url validated; unsafe schemes drop the link)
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

/**
 * Whether a string contains any of the five composer marks. Cheap heuristic used by the action layer
 * to decide whether a body is worth transforming — a body with no markers stays plain text.
 */
export function hasChatMarkdown(input: string): boolean {
  return (
    new RegExp(BOLD_SRC).test(input) ||
    new RegExp(ITALIC_SRC).test(input) ||
    new RegExp(STRIKE_SRC).test(input) ||
    /`[^`\n]+`/.test(input) ||
    /\[[^\]\n]+\]\([^)\s]+\)/.test(input)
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

/**
 * Transform the composer's markdown-ish string into safe HTML for the five supported marks. Newlines
 * become `<br>` so multi-line messages preserve their shape (the plain-text path uses CSS
 * `whitespace-pre-wrap`; the HTML path needs explicit breaks). The result is still passed through
 * `sanitizeEmailHtml` at the boundary — this function is conservative, not the sole trust boundary.
 */
export function chatMarkdownToHtml(input: string): string {
  if (!input) return '';
  const escaped = escapeHtml(input);
  const marked = applyMarks(escaped);
  return marked.replace(/\r?\n/g, '<br>');
}

/**
 * Reverse of {@link chatMarkdownToHtml} for the five supported marks: turn a stored (sanitized) HTML
 * body back into the composer's markdown source. Used to SEED the inline-edit textarea for a formatted
 * message so editing round-trips (edit markdown → re-transform on save) instead of exposing raw tags.
 * Tag replacements run first (link tags may carry sanitizer-added attributes like `rel`/`target`, so
 * the opener is matched loosely), residual tags are stripped, then entities are unescaped LAST so any
 * escaped `<`/`&` inside the text is restored to literal characters — the inverse of the escape-first
 * forward pass.
 */
export function chatHtmlToMarkdown(html: string): string {
  if (!html) return '';
  const withMarks = html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<strong>([\s\S]*?)<\/strong>/gi, '*$1*')
    .replace(/<em>([\s\S]*?)<\/em>/gi, '_$1_')
    .replace(/<s>([\s\S]*?)<\/s>/gi, '~$1~')
    .replace(/<code>([\s\S]*?)<\/code>/gi, '`$1`')
    .replace(/<a\b[^>]*?href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, '[$2]($1)')
    .replace(/<[^>]+>/g, '');
  return withMarks
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');
}
