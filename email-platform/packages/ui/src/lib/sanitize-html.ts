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
  'form',
  'input',
  'button',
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
]);

/** Tags on which a scrubbed `style` attribute survives (the toolbar only styles these). */
const STYLE_TAGS = new Set(['span', 'p', 'div', 'td', 'th', 'li']);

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
 * Strict inline-style allowlist for the rich-text toolbar (text/highlight colour, alignment, font).
 * Only these five properties survive, and each value is validated below — everything else (position,
 * behavior, url(), expression(), …) is dropped. This is deliberately far narrower than CSS at large.
 */
const ALLOWED_STYLE_PROPS = new Set([
  'color',
  'background-color',
  'text-align',
  'font-family',
  'font-size',
]);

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
    if (ok) kept.push(`${prop}: ${value}`);
  }
  return kept.join('; ');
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

  // 3. Rebuild every remaining tag from an allowlist, scrubbing attributes.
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
          const style = sanitizeStyle(value);
          if (style) safeAttrs.push(`style="${style.replace(/"/g, '&quot;')}"`);
          continue;
        }
        if (!ALLOWED_ATTRS.has(attr)) continue;
        if (attr === 'align' && !ALLOWED_ALIGN.has(value.toLowerCase())) continue;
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
      // Force external links to open safely.
      if (tag === 'a' && safeAttrs.some((s) => s.startsWith('href='))) {
        safeAttrs.push('rel="noopener noreferrer nofollow"');
      }
      return `<${tag}${safeAttrs.length ? ' ' + safeAttrs.join(' ') : ''}>`;
    },
  );

  return html.trim();
}
