/**
 * Email HTML sanitiser (Doc-2 UI-THREAD-002, UI-RISK-07).
 *
 * Allowlist-based, dependency-free, deterministic so it runs identically on the server (where email
 * is rendered) and in tests. It guarantees: no script execution, no dangerous embeds, no event
 * handlers, no javascript:/data: navigations, while preserving document reading order for AT.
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
]);

function isSafeUrl(value: string): boolean {
  const v = Array.from(value.trim().toLowerCase())
    .filter((ch) => ch.charCodeAt(0) > 0x1f)
    .join('');
  if (v.startsWith('javascript:') || v.startsWith('vbscript:')) return false;
  if (v.startsWith('data:') && !v.startsWith('data:image/')) return false;
  return true;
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
        if (attr === 'style') continue; // drop inline style (can carry url()/expression())
        if (!ALLOWED_ATTRS.has(attr)) continue;
        if ((attr === 'href' || attr === 'src') && !isSafeUrl(value)) continue;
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
