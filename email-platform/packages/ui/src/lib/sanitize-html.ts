/**
 * Email HTML sanitiser (Doc-2 UI-THREAD-002, UI-RISK-07).
 *
 * Allowlist-based, dependency-free, deterministic so it runs identically on the server (where email
 * is rendered) and in tests. It guarantees: no script execution, no dangerous embeds, no event
 * handlers, no javascript:/data: navigations, while preserving document reading order for AT.
 *
 * Inline images are supported: `<img>` survives with a validated src (https/http/cid/relative, or a
 * bounded data:image raster URI — never SVG), numeric width/height, and a sizing-only style subset.
 *
 * In production this is paired with a restrictive CSP and (optionally) a sandboxed iframe; the
 * string-level guarantees here are what the unit tests assert.
 */

/**
 * Elements removed TOGETHER WITH their content (script-like payload carriers). Deliberately NOT
 * here: `button` and `form` — transactional emails wrap their call-to-action label in these, and
 * removing the content would make the CTA vanish; they are stripped tag-only by the allowlist pass
 * below, so the label text survives.
 */
const BLOCK_ELEMENTS = [
  'script',
  'style',
  'iframe',
  'object',
  'embed',
  'noscript',
  'template',
  'link',
  'meta',
  'base',
  'input',
  'svg',
  'math',
];

const ALLOWED_TAGS = new Set([
  'a',
  'p',
  'br',
  'div',
  'span',
  'b',
  'strong',
  'i',
  'em',
  'u',
  's',
  'sub',
  'sup',
  'ul',
  'ol',
  'li',
  'blockquote',
  'pre',
  'code',
  'hr',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'table',
  'thead',
  'tbody',
  'tfoot',
  'tr',
  'td',
  'th',
  'caption',
  'col',
  'colgroup',
  'img',
  'figure',
  'figcaption',
  'center',
]);

const ALLOWED_ATTRS = new Set([
  'href',
  'src',
  'alt',
  'title',
  'width',
  'height',
  'colspan',
  'rowspan',
  'dir',
  'lang',
  'align',
  // Legacy table-based email layout (each value-validated below).
  'bgcolor',
  'valign',
  'cellpadding',
  'cellspacing',
]);

/**
 * Tags on which a scrubbed `style` attribute survives: the toolbar's text tags, plus `a` and
 * `table` because transactional email CTAs are styled anchors inside presentational tables.
 */
const STYLE_TAGS = new Set(['span', 'p', 'div', 'td', 'th', 'li', 'a', 'table']);

/**
 * Inline images (body + signature) are allowed only for image URLs. On `<img>` the sole styleable
 * properties are sizing (`max-width`, `width`, `height`) — never colour/position/behaviour — so a
 * mail author can constrain an image without smuggling a layout/exfiltration payload.
 */
const IMG_STYLE_PROPS = new Set(['max-width', 'width', 'height']);

/** Cap on a base64 data:image URI (~2 MB of encoded payload) to bound inlined-image bloat/DoS. */
const MAX_DATA_IMAGE_LEN = 2 * 1024 * 1024;

/** data:image subtypes we render inline. SVG is excluded (it can carry script). */
const DATA_IMAGE_RE = /^data:image\/(png|jpe?g|gif|webp)[;,]/;

/** A CSS length that is safe to echo for image sizing: positive px/%, or the `auto` keyword. */
function isSafeImgLength(raw: string): boolean {
  const v = raw.trim().toLowerCase();
  if (v === 'auto') return true;
  return /^\d{1,4}(?:\.\d+)?(?:px|%)$/.test(v);
}

/**
 * Rebuild an inline `style` attribute for an `<img>`, keeping only validated sizing declarations.
 * Anything unknown, mal-valued, or carrying a dangerous token is dropped. Returns '' when nothing
 * survives (the caller then omits the attribute entirely).
 */
function sanitizeImgStyle(raw: string): string {
  const kept: string[] = [];
  for (const decl of raw.split(';')) {
    const idx = decl.indexOf(':');
    if (idx === -1) continue;
    const prop = decl.slice(0, idx).trim().toLowerCase();
    const value = decl.slice(idx + 1).trim();
    if (!IMG_STYLE_PROPS.has(prop) || value === '') continue;
    if (/url\(|expression|javascript:|\\|\/\*|@import/i.test(value)) continue;
    if (isSafeImgLength(value)) kept.push(`${prop}: ${value}`);
  }
  return kept.join('; ');
}

/** `align="…"` values accepted on block/table cells (mirrors the alignment toolbar). */
const ALLOWED_ALIGN = new Set(['left', 'right', 'center', 'justify']);

/**
 * Strict inline-style allowlist: the rich-text toolbar's properties (text/highlight colour,
 * alignment, font) plus the small set transactional emails need for CTA buttons and preheaders
 * (display, padding, border-radius, text-decoration, font-weight, line-height, max-width/height).
 * Each value is validated below — everything else (position, behavior, url(), expression(), …) is
 * dropped. This is deliberately far narrower than CSS at large.
 */
const ALLOWED_STYLE_PROPS = new Set([
  'color',
  'background-color',
  'text-align',
  'font-family',
  'font-size',
  'display',
  'padding',
  'border-radius',
  'text-decoration',
  'font-weight',
  'line-height',
  'max-width',
  'max-height',
]);

/** display values we echo. `none` is included so email preheader/preview text stays hidden. */
const ALLOWED_DISPLAY = new Set(['inline', 'inline-block', 'block', 'none']);

/** text-decoration keywords we echo (no colours/styles — keywords only). */
const ALLOWED_TEXT_DECORATION = new Set(['none', 'underline', 'line-through']);

/** `valign="…"` values accepted on table cells. */
const ALLOWED_VALIGN = new Set(['top', 'middle', 'bottom', 'baseline']);

/** 1–4 whitespace-separated CSS lengths (0, px or %) — for padding / border-radius shorthands. */
function isSafeLengthList(raw: string): boolean {
  const parts = raw.trim().toLowerCase().split(/\s+/);
  if (parts.length === 0 || parts.length > 4) return false;
  return parts.every((p) => p === '0' || /^\d{1,4}(?:\.\d+)?(?:px|%)$/.test(p));
}

function isSafeFontWeight(raw: string): boolean {
  return /^(?:normal|bold|bolder|lighter|[1-9]00)$/.test(raw.trim().toLowerCase());
}

/** line-height: a unitless multiplier, px, or % — nothing else. */
function isSafeLineHeight(raw: string): boolean {
  return /^\d{1,3}(?:\.\d+)?(?:px|%)?$/.test(raw.trim().toLowerCase());
}

function isSafeTextDecoration(raw: string): boolean {
  const parts = raw.trim().toLowerCase().split(/\s+/);
  return parts.length > 0 && parts.every((p) => ALLOWED_TEXT_DECORATION.has(p));
}

/**
 * Anti-camouflage rule for hyperlink styling: a link may recolour its text and drop its underline
 * ONLY when it is visibly button-shaped (declares a background-color). Without one, the
 * color/text-decoration/font-weight declarations are stripped so a sender cannot disguise a link
 * as plain body text (phishing) — the browser's default link affordance stays.
 */
function enforceLinkAffordance(style: string): string {
  if (/(?:^|;)\s*background-color:/i.test(style)) return style;
  return style
    .split('; ')
    .filter((decl) => !/^(?:color|text-decoration|font-weight):/i.test(decl))
    .join('; ');
}

/** Web-safe font families the font picker offers (lower-cased, quotes stripped for matching). */
const ALLOWED_FONT_FAMILIES = new Set([
  'arial',
  'helvetica',
  'times new roman',
  'times',
  'georgia',
  'courier new',
  'courier',
  'verdana',
  'tahoma',
  'trebuchet ms',
  'monospace',
  'sans-serif',
  'serif',
  'system-ui',
]);

/** Named font sizes the size picker maps to (px sizes are validated separately). */
const ALLOWED_FONT_SIZE_KEYWORDS = new Set([
  'small',
  'medium',
  'large',
  'x-large',
  'xx-large',
  'smaller',
  'larger',
]);

/** Strip control chars and lower-case so obfuscated schemes (`java\tscript:`) can't slip past. */
function normalizeUrl(value: string): string {
  return Array.from(value.trim().toLowerCase())
    .filter((ch) => ch.charCodeAt(0) > 0x1f)
    .join('');
}

function isSafeUrl(value: string): boolean {
  const v = normalizeUrl(value);
  if (v.startsWith('javascript:') || v.startsWith('vbscript:')) return false;
  if (v.startsWith('data:') && !v.startsWith('data:image/')) return false;
  return true;
}

/**
 * A safe `<img src>`: an https/http/cid/relative reference, OR a bounded data: URI restricted to the
 * raster image subtypes (png/jpe?g/gif/webp). SVG and every non-image data: URI are rejected because
 * they can execute script. javascript:/vbscript: are rejected. This is stricter than {@link isSafeUrl}
 * (which governs `href`), reflecting that an image src is fetched/decoded automatically.
 */
function isSafeImageSrc(value: string): boolean {
  const v = normalizeUrl(value);
  if (v.startsWith('javascript:') || v.startsWith('vbscript:')) return false;
  if (v.startsWith('data:')) {
    if (!DATA_IMAGE_RE.test(v)) return false;
    return v.length <= MAX_DATA_IMAGE_LEN;
  }
  return true;
}

/** True for a colour literal that cannot smuggle a url()/expression() payload: #hex, rgb()/rgba(), or a bare name. */
function isSafeColor(raw: string): boolean {
  const v = raw.trim().toLowerCase();
  if (/^#[0-9a-f]{3,8}$/.test(v)) return true;
  if (/^rgba?\(\s*[0-9.,\s%]+\)$/.test(v)) return true;
  return /^[a-z]+$/.test(v); // named colours (red, transparent, …) — letters only
}

/** True for a font-size that is a positive px value or a known keyword. */
function isSafeFontSize(raw: string): boolean {
  const v = raw.trim().toLowerCase();
  if (/^\d{1,3}(?:\.\d+)?px$/.test(v)) return true;
  return ALLOWED_FONT_SIZE_KEYWORDS.has(v);
}

/** True for a font-family list whose every entry is on the web-safe allowlist. */
function isSafeFontFamily(raw: string): boolean {
  const parts = raw.split(',').map((p) =>
    p
      .trim()
      .replace(/^["']|["']$/g, '')
      .toLowerCase(),
  );
  return parts.length > 0 && parts.every((p) => ALLOWED_FONT_FAMILIES.has(p));
}

/**
 * Rebuild an inline `style` attribute keeping only allowlisted, validated declarations. Any property
 * that is unknown, mal-valued, or carries a dangerous token (`url(`, `expression`, `\`, `/*`) is
 * dropped. Returns '' when nothing survives (the caller then omits the attribute entirely).
 */
function sanitizeStyle(raw: string): string {
  const kept: string[] = [];
  for (const decl of raw.split(';')) {
    const idx = decl.indexOf(':');
    if (idx === -1) continue;
    const prop = decl.slice(0, idx).trim().toLowerCase();
    const value = decl.slice(idx + 1).trim();
    if (!ALLOWED_STYLE_PROPS.has(prop) || value === '') continue;
    // Blanket-reject anything that could be an escape / function / comment payload.
    if (/url\(|expression|javascript:|\\|\/\*|@import/i.test(value)) continue;
    let ok = false;
    if (prop === 'color' || prop === 'background-color') ok = isSafeColor(value);
    else if (prop === 'text-align') ok = ALLOWED_ALIGN.has(value.toLowerCase());
    else if (prop === 'font-family') ok = isSafeFontFamily(value);
    else if (prop === 'font-size') ok = isSafeFontSize(value);
    else if (prop === 'display') ok = ALLOWED_DISPLAY.has(value.toLowerCase());
    else if (prop === 'padding' || prop === 'border-radius') ok = isSafeLengthList(value);
    else if (prop === 'text-decoration') ok = isSafeTextDecoration(value);
    else if (prop === 'font-weight') ok = isSafeFontWeight(value);
    else if (prop === 'line-height') ok = isSafeLineHeight(value);
    else if (prop === 'max-width' || prop === 'max-height') ok = isSafeImgLength(value);
    if (ok) kept.push(`${prop}: ${value}`);
  }
  return kept.join('; ');
}

/**
 * Encode literal `>` characters that sit INSIDE a quoted attribute value as `&gt;`, so the
 * tag-rebuild regex below (whose attribute section is `[^>]*`) cannot be terminated early by them.
 * Without this, `<div title="a>b">` was cut at the first `>` and the tail (`b">`) leaked into the
 * rendered text — content garbling usable for spoofing (verified non-escalatable to XSS: any tag
 * after the cut is still matched and allowlisted independently).
 *
 * Only literal `>` is rewritten, never `&`, so already-encoded input (`&gt;`) passes through
 * untouched and the pass is idempotent.
 */
function encodeGtInsideQuotedAttrValues(html: string): string {
  let out = '';
  let i = 0;
  while (i < html.length) {
    if (isTagStart(html, i)) {
      const [text, next] = encodeOneTag(html, i);
      out += text;
      i = next;
    } else {
      out += html[i];
      i += 1;
    }
  }
  return out;
}

/** True when `html[i]` begins a tag: `<` followed by a letter, or `</` followed by a letter. */
function isTagStart(html: string, i: number): boolean {
  if (html[i] !== '<') return false;
  const next = html[i + 1] ?? '';
  if (/[a-zA-Z]/.test(next)) return true;
  return next === '/' && /[a-zA-Z]/.test(html[i + 2] ?? '');
}

/**
 * Encode a single tag starting at `start` (where `html[start]` is `<`), returning the emitted text
 * and the index to resume scanning from. A quote opens an attribute value only when it directly
 * follows `=` (ignoring whitespace) — mirroring the HTML tokenizer and the attribute regex below —
 * so an apostrophe inside an unquoted value (`title=don't`) does not open a quote context.
 *
 * Bail-outs return the RAW segment unchanged, so downstream behaviour is exactly the pre-existing
 * regex semantics and any garbling stays confined to this single malformed tag (an unmatched quote
 * must never swallow later, well-formed markup — e.g. a CTA link further down the email):
 *  - a new tag-start (`<x` / `</x`) appears while a quote is open → the quote is unmatched;
 *  - a new tag-start appears while no quote is open → this tag was never closed;
 *  - end of input is reached inside the tag.
 */
function encodeOneTag(html: string, start: number): [text: string, next: number] {
  let encoded = html[start];
  let quote = '';
  let prevNonSpace = '';
  let i = start + 1;
  while (i < html.length) {
    const c = html[i];
    if (isTagStart(html, i)) return [html.slice(start, i), i];
    if (quote) {
      if (c === quote) {
        quote = '';
        prevNonSpace = c;
        encoded += c;
      } else {
        encoded += c === '>' ? '&gt;' : c;
      }
    } else if ((c === '"' || c === "'") && prevNonSpace === '=') {
      quote = c;
      encoded += c;
    } else if (c === '>') {
      return [encoded + c, i + 1];
    } else {
      if (!/\s/.test(c)) prevNonSpace = c;
      encoded += c;
    }
    i += 1;
  }
  return [html.slice(start, i), i];
}

export function sanitizeEmailHtml(input: string): string {
  if (!input) return '';
  let html = input;

  // 1. Drop comments (can hide conditional/script payloads).
  html = html.replace(/<!--[\s\S]*?-->/g, '');

  // 2. Remove dangerous elements together with their content.
  for (const tag of BLOCK_ELEMENTS) {
    const withContent = new RegExp(`<${tag}\\b[\\s\\S]*?</${tag}>`, 'gi');
    html = html.replace(withContent, '');
    const selfClosing = new RegExp(`<${tag}\\b[^>]*/?>`, 'gi');
    html = html.replace(selfClosing, '');
  }

  // 3. Encode literal `>` inside quoted attribute values so the rebuild regex below cannot be
  //    terminated early by them (which leaked the tag remainder as visible text).
  html = encodeGtInsideQuotedAttrValues(html);

  // 4. Rebuild every remaining tag from an allowlist, scrubbing attributes.
  html = html.replace(
    /<(\/?)([a-zA-Z][a-zA-Z0-9]*)\b([^>]*)>/g,
    (_m, slash: string, name: string, attrs: string) => {
      const tag = name.toLowerCase();
      if (!ALLOWED_TAGS.has(tag)) return '';
      if (slash) return `</${tag}>`;
      const safeAttrs: string[] = [];
      const attrRe = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/g;
      let a: RegExpExecArray | null;
      while ((a = attrRe.exec(attrs)) !== null) {
        const attr = a[1].toLowerCase();
        const value = a[3] ?? a[4] ?? a[5] ?? '';
        if (attr.startsWith('on')) continue; // event handlers
        if (attr === 'style') {
          // Inline style is allowed on styleable tags (toolbar props) and on <img> (sizing only).
          if (tag === 'img') {
            const imgStyle = sanitizeImgStyle(value);
            if (imgStyle) safeAttrs.push(`style="${imgStyle.replace(/"/g, '&quot;')}"`);
            continue;
          }
          if (!STYLE_TAGS.has(tag)) continue;
          let style = sanitizeStyle(value);
          if (tag === 'a') style = enforceLinkAffordance(style);
          if (style) safeAttrs.push(`style="${style.replace(/"/g, '&quot;')}"`);
          continue;
        }
        if (!ALLOWED_ATTRS.has(attr)) continue;
        if (attr === 'align' && !ALLOWED_ALIGN.has(value.toLowerCase())) continue;
        if (attr === 'valign' && !ALLOWED_VALIGN.has(value.toLowerCase())) continue;
        if (attr === 'bgcolor' && !isSafeColor(value)) continue;
        if ((attr === 'cellpadding' || attr === 'cellspacing') && !/^\d{1,3}$/.test(value)) {
          continue;
        }
        // On <img>, width/height must be bare numbers (no "100px", no expression()).
        if (tag === 'img' && (attr === 'width' || attr === 'height') && !/^\d{1,4}$/.test(value)) {
          continue;
        }
        // Image sources use the stricter image-only URL policy (bounded data:image, no svg/script).
        if (attr === 'src' && tag === 'img') {
          if (!isSafeImageSrc(value)) continue;
        } else if (attr === 'href' || attr === 'src') {
          if (!isSafeUrl(value)) continue;
        }
        safeAttrs.push(`${attr}="${value.replace(/"/g, '&quot;')}"`);
      }
      // Force hyperlinks to open safely in a new tab (never navigate the webmail app away, never
      // hand the opener to the target). The incoming target attribute is always discarded above.
      if (tag === 'a' && safeAttrs.some((s) => s.startsWith('href='))) {
        safeAttrs.push('rel="noopener noreferrer nofollow"', 'target="_blank"');
      }
      return `<${tag}${safeAttrs.length ? ' ' + safeAttrs.join(' ') : ''}>`;
    },
  );

  return html.trim();
}
