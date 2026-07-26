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
  // Legacy typography tags Gmail also renders.
  'font',
  'small',
  'big',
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
  // Legacy table/typography email layout (each value-validated below).
  'bgcolor',
  'valign',
  'cellpadding',
  'cellspacing',
  'border',
  'hspace',
  'vspace',
  'color',
  'face',
  'size',
]);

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

/** display values we echo. `none` is included so email preheader/preview text stays hidden. */
const ALLOWED_DISPLAY = new Set(['inline', 'inline-block', 'block', 'none', 'table', 'table-cell']);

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

/** line-height: a unitless multiplier, px, em, % or the `normal` keyword — nothing else. */
function isSafeLineHeight(raw: string): boolean {
  const v = raw.trim().toLowerCase();
  return v === 'normal' || /^\d{1,3}(?:\.\d+)?(?:px|%|em)?$/.test(v);
}

function isSafeTextDecoration(raw: string): boolean {
  const parts = raw.trim().toLowerCase().split(/\s+/);
  return parts.length > 0 && parts.every((p) => ALLOWED_TEXT_DECORATION.has(p));
}

/** A non-negative box-sizing value: 0 | auto | px | % | em. Used for width/height/min/max/indent. */
function isSafeSizeValue(raw: string): boolean {
  const v = raw.trim().toLowerCase();
  return v === 'auto' || v === '0' || /^\d{1,4}(?:\.\d+)?(?:px|%|em)$/.test(v);
}

/** 1–4 margin tokens: 0 | auto | px | % | em — never negative (negative margins can pull overlays). */
function isSafeMarginList(raw: string): boolean {
  const parts = raw.trim().toLowerCase().split(/\s+/);
  if (parts.length === 0 || parts.length > 4) return false;
  return parts.every((p) => p === '0' || p === 'auto' || /^\d{1,4}(?:\.\d+)?(?:px|%|em)$/.test(p));
}

const BORDER_STYLE_KEYWORDS = new Set(['solid', 'dashed', 'dotted', 'double', 'none', 'hidden']);

/** `border` shorthand: up to `<width> <style> <color>` in any order (e.g. "1px solid #e6e6e6"). */
function isSafeBorder(raw: string): boolean {
  const parts = raw.trim().split(/\s+/);
  if (parts.length === 0 || parts.length > 3) return false;
  return parts.every(
    (p) =>
      p === '0' ||
      BORDER_STYLE_KEYWORDS.has(p.toLowerCase()) ||
      /^\d{1,2}(?:\.\d+)?px$/.test(p.toLowerCase()) ||
      isSafeColor(p),
  );
}

function isSafeBorderStyleList(raw: string): boolean {
  const parts = raw.trim().toLowerCase().split(/\s+/);
  return parts.length >= 1 && parts.length <= 4 && parts.every((p) => BORDER_STYLE_KEYWORDS.has(p));
}

function isSafeColorList(raw: string): boolean {
  const parts = raw.trim().split(/\s+/);
  return parts.length >= 1 && parts.length <= 4 && parts.every((p) => isSafeColor(p));
}

const VERTICAL_ALIGN_KEYWORDS = new Set([
  'top',
  'middle',
  'bottom',
  'baseline',
  'text-top',
  'text-bottom',
  'sub',
  'super',
]);

/**
 * vertical-align: keywords, or a SMALL px offset. The numeric range is deliberately clamped to
 * ±MAX_VERTICAL_ALIGN_PX — enough for icon/baseline nudging (the only legitimate email use), far
 * too little to shift content over unrelated parts of the message. It is the one displacement
 * primitive in this allowlist, so an unbounded value would reintroduce overlay spoofing that
 * excluding `position`/`z-index`/negative margins is meant to prevent.
 */
const MAX_VERTICAL_ALIGN_PX = 40;

function isSafeVerticalAlign(raw: string): boolean {
  const v = raw.trim().toLowerCase();
  if (VERTICAL_ALIGN_KEYWORDS.has(v)) return true;
  const px = v.match(/^(-?\d{1,3}(?:\.\d+)?)px$/);
  return px !== null && Math.abs(Number.parseFloat(px[1]!)) <= MAX_VERTICAL_ALIGN_PX;
}

/** letter-spacing: normal or a small px value; negatives are common in headings and cannot overlay. */
function isSafeLetterSpacing(raw: string): boolean {
  const v = raw.trim().toLowerCase();
  return v === 'normal' || v === '0' || /^-?\d{1,2}(?:\.\d+)?px$/.test(v);
}

/**
 * `font` shorthand — `[style] [weight] size[/line-height] family` (e.g. "600 14px/1.2 Arial,
 * sans-serif"). Email templates rely on it to restore text inside `font-size: 0` wrappers, so
 * dropping it can render a CTA label invisible. Each component reuses its dedicated validator.
 */
function isSafeFontShorthand(raw: string): boolean {
  const m = raw
    .trim()
    .match(
      /^(?:(?:normal|italic|oblique)\s+)?(?:(?:normal|bold|bolder|lighter|[1-9]00)\s+)?(\S+)\s+(.+)$/i,
    );
  if (!m) return false;
  const segments = m[1]!.split('/');
  if (segments.length > 2) return false; // `14px/1.2/1.3` is not a valid shorthand
  const [size, lineHeight] = segments;
  if (!size || !isSafeFontSize(size)) return false;
  if (lineHeight !== undefined && !isSafeLineHeight(lineHeight)) return false;
  return isSafeFontFamily(m[2]!);
}

/**
 * True when a colour value would paint nothing: the `transparent` keyword or a zero-alpha rgba().
 * A link "styled like a button" with an invisible fill is not a button — it is camouflage.
 */
function isInvisibleColor(raw: string): boolean {
  const v = raw.trim().toLowerCase();
  if (v === 'transparent') return true;
  const rgba = v.match(/^rgba?\(([^)]*)\)$/);
  if (!rgba) return false;
  const parts = rgba[1]!.split(',').map((p) => p.trim());
  if (parts.length < 4) return false;
  return Number.parseFloat(parts[3]!) === 0;
}

/**
 * Anti-camouflage rule for hyperlink styling: a link may recolour its text, drop its underline or
 * change its weight ONLY when it is visibly button-shaped — i.e. it paints an actual background.
 * A missing, `transparent`, or zero-alpha background does NOT qualify, so a sender cannot disguise
 * a link as plain body text (phishing); the browser's default link affordance stays.
 *
 * `font` is filtered alongside the longhands because the shorthand also sets weight.
 */
function enforceLinkAffordance(style: string): string {
  const background = style.match(/(?:^|;\s*)background(?:-color)?:\s*([^;]+)/i);
  if (background && !isInvisibleColor(background[1]!)) return style;
  return style
    .split('; ')
    .filter((decl) => !/^(?:color|text-decoration|font-weight|font):/i.test(decl))
    .join('; ');
}

/** Upper bound on a font-family list, so a pathological value can't bloat the rendered attribute. */
const MAX_FONT_FAMILY_LEN = 200;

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

/**
 * True for a font-size that is an absolute px/pt/rem value, `0` (the whitespace-collapse hack in
 * table email layouts), or a known keyword.
 *
 * `em` and `%` are deliberately REJECTED here: both are relative to the PARENT's computed size, so
 * nested declarations compound (20 levels of `font-size: 10em` from a few hundred bytes of HTML
 * computes to an astronomic pixel size and hangs the renderer — a "CSS bomb" that fires simply by
 * opening the message). `rem` is root-relative and cannot compound, and absolute units cover every
 * legitimate email use. Relative units stay allowed on non-compounding properties (width, margin,
 * line-height), whose `em` basis is this now-bounded font-size.
 */
function isSafeFontSize(raw: string): boolean {
  const v = raw.trim().toLowerCase();
  if (v === '0') return true;
  if (/^\d{1,3}(?:\.\d+)?(?:px|pt|rem)$/.test(v)) return true;
  return ALLOWED_FONT_SIZE_KEYWORDS.has(v);
}

/**
 * True for a font-family list made only of characters a font name can legally contain: letters,
 * digits, spaces, quotes, commas, and `-._` (so modern stacks like
 * `Inter, -apple-system, "Segoe UI", Roboto, sans-serif` survive intact).
 *
 * This is a CHARACTER allowlist, not a name allowlist. An earlier name allowlist of ~14 web-safe
 * fonts silently rejected every modern stack — and because a rejected family kills the whole `font`
 * shorthand, a template that restores text with `font: 600 14px/1.2 Inter, …` inside a
 * `font-size: 0` wrapper rendered its label at 0px (an invisible CTA). A font NAME cannot execute
 * anything; what matters is that parens, backslashes and semicolons — the payload characters for
 * `url(…)` / `expression(…)` / declaration smuggling — cannot appear.
 */
function isSafeFontFamily(raw: string): boolean {
  const v = raw.trim();
  if (v === '' || v.length > MAX_FONT_FAMILY_LEN) return false;
  if (!/[a-zA-Z]/.test(v)) return false;
  return /^[a-zA-Z0-9\s,'"._-]+$/.test(v);
}

/**
 * The full inline-style allowlist, property → value validator. Modelled on the CSS property set
 * Gmail preserves in HTML email, minus everything that could position content over the app UI or
 * exfiltrate (`position`, `z-index`, negative margins, `url(…)` values, `opacity`, floats). This is
 * what makes table-layout transactional email (CTA buttons, bordered cards, preheaders) render
 * faithfully while staying strictly validated.
 */
const STYLE_VALIDATORS: Readonly<Record<string, (value: string) => boolean>> = {
  // Text and colour (rich-text toolbar + email typography).
  color: isSafeColor,
  'background-color': isSafeColor,
  background: isSafeColor, // colour-only shorthand; any url()/image form is rejected
  'text-align': (v) => ALLOWED_ALIGN.has(v.toLowerCase()),
  'font-family': isSafeFontFamily,
  'font-size': isSafeFontSize,
  'font-weight': isSafeFontWeight,
  'font-style': (v) => ['normal', 'italic', 'oblique'].includes(v.toLowerCase()),
  font: isSafeFontShorthand,
  'line-height': isSafeLineHeight,
  'letter-spacing': isSafeLetterSpacing,
  'text-decoration': isSafeTextDecoration,
  'text-transform': (v) =>
    ['none', 'uppercase', 'lowercase', 'capitalize'].includes(v.toLowerCase()),
  'text-indent': isSafeSizeValue,
  'white-space': (v) => ['normal', 'nowrap', 'pre-line', 'pre-wrap'].includes(v.toLowerCase()),
  'list-style-type': (v) =>
    ['none', 'disc', 'circle', 'square', 'decimal'].includes(v.toLowerCase()),
  // Box model (email layout is tables + spacing; never negative, never positioned).
  display: (v) => ALLOWED_DISPLAY.has(v.toLowerCase()),
  padding: isSafeLengthList,
  margin: isSafeMarginList,
  'margin-top': isSafeMarginList,
  'margin-right': isSafeMarginList,
  'margin-bottom': isSafeMarginList,
  'margin-left': isSafeMarginList,
  width: isSafeSizeValue,
  height: isSafeSizeValue,
  'min-width': isSafeSizeValue,
  'min-height': isSafeSizeValue,
  'max-width': isSafeSizeValue,
  'max-height': isSafeSizeValue,
  'vertical-align': isSafeVerticalAlign,
  // `overflow: hidden` only CLIPS a box (it cannot position or reveal anything), and it is half of
  // the standard preheader-hiding idiom `max-height: 0; overflow: hidden` — without it that hidden
  // preview text renders as a duplicate first line of the message.
  overflow: (v) => ['hidden', 'visible', 'auto', 'scroll'].includes(v.toLowerCase()),
  // Borders (cards, dividers, buttons).
  border: isSafeBorder,
  'border-top': isSafeBorder,
  'border-right': isSafeBorder,
  'border-bottom': isSafeBorder,
  'border-left': isSafeBorder,
  'border-width': isSafeLengthList,
  'border-style': isSafeBorderStyleList,
  'border-color': isSafeColorList,
  'border-radius': isSafeLengthList,
  'border-collapse': (v) => ['collapse', 'separate'].includes(v.toLowerCase()),
  'border-spacing': isSafeLengthList,
};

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
    const validate = STYLE_VALIDATORS[prop];
    if (!validate || value === '') continue;
    // Blanket-reject anything that could be an escape / function / comment payload.
    if (/url\(|expression|javascript:|\\|\/\*|@import/i.test(value)) continue;
    if (validate(value)) kept.push(`${prop}: ${value}`);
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
          // Inline style is allowed on every rendered tag (Gmail model); <img> keeps the stricter
          // sizing-only subset because its src is auto-fetched.
          if (tag === 'img') {
            const imgStyle = sanitizeImgStyle(value);
            if (imgStyle) safeAttrs.push(`style="${imgStyle.replace(/"/g, '&quot;')}"`);
            continue;
          }
          let style = sanitizeStyle(value);
          if (tag === 'a') style = enforceLinkAffordance(style);
          if (style) safeAttrs.push(`style="${style.replace(/"/g, '&quot;')}"`);
          continue;
        }
        if (!ALLOWED_ATTRS.has(attr)) continue;
        if (attr === 'align' && !ALLOWED_ALIGN.has(value.toLowerCase())) continue;
        if (attr === 'valign' && !ALLOWED_VALIGN.has(value.toLowerCase())) continue;
        if (attr === 'bgcolor' && !isSafeColor(value)) continue;
        if (attr === 'color' && !isSafeColor(value)) continue;
        if (attr === 'face' && !isSafeFontFamily(value)) continue;
        if (attr === 'size' && !/^[+-]?[1-7]$/.test(value)) continue;
        if (
          (attr === 'cellpadding' ||
            attr === 'cellspacing' ||
            attr === 'border' ||
            attr === 'hspace' ||
            attr === 'vspace') &&
          !/^\d{1,3}$/.test(value)
        ) {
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
