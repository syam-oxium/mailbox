import { describe, it, expect } from 'vitest';
import {
  chatMarkdownToHtml,
  chatHtmlToMarkdown,
  hasChatMarkdown,
  isSafeLinkUrl,
  escapeHtml,
} from './chat-markdown';

describe('chat-markdown / escapeHtml', () => {
  it('escapes HTML-significant characters so user markup is inert', () => {
    expect(escapeHtml('<img src=x onerror=alert(1)>')).toBe('&lt;img src=x onerror=alert(1)&gt;');
    expect(escapeHtml('a & b "c" \'d\'')).toBe('a &amp; b &quot;c&quot; &#39;d&#39;');
  });
});

describe('chat-markdown / chatMarkdownToHtml (the five marks)', () => {
  it('wraps bold / italic / strike / code with the fixed tag set', () => {
    expect(chatMarkdownToHtml('*bold*')).toBe('<strong>bold</strong>');
    expect(chatMarkdownToHtml('_italic_')).toBe('<em>italic</em>');
    expect(chatMarkdownToHtml('~strike~')).toBe('<s>strike</s>');
    expect(chatMarkdownToHtml('`code`')).toBe('<code>code</code>');
  });

  it('renders a safe link and preserves surrounding text', () => {
    expect(chatMarkdownToHtml('see [docs](https://example.com) now')).toBe(
      'see <a href="https://example.com">docs</a> now',
    );
  });

  it('does not re-scan inside a code span', () => {
    // The asterisks inside backticks stay literal.
    expect(chatMarkdownToHtml('`a*b*c`')).toBe('<code>a*b*c</code>');
  });

  it('converts newlines to <br> and preserves multiple marks', () => {
    expect(chatMarkdownToHtml('*a*\n_b_')).toBe('<strong>a</strong><br><em>b</em>');
  });

  it('escapes raw HTML BEFORE applying marks — no injection', () => {
    const out = chatMarkdownToHtml('*<script>alert(1)</script>*');
    expect(out).toBe('<strong>&lt;script&gt;alert(1)&lt;/script&gt;</strong>');
    expect(out).not.toContain('<script>');
  });

  it('drops a link with a dangerous scheme, leaving it as literal text', () => {
    const out = chatMarkdownToHtml('[x](javascript:alert(1))');
    // No anchor and no clickable href is emitted for an unsafe scheme.
    expect(out).not.toContain('<a');
    expect(out).not.toContain('href=');
    // The bracketed text survives verbatim as inert text (no link emitted).
    expect(out).toContain('[x](javascript:alert(1))');
  });

  it('leaves a stray unmatched marker as literal text', () => {
    expect(chatMarkdownToHtml('a * b')).toBe('a * b');
  });
});

describe('chat-markdown / isSafeLinkUrl', () => {
  it('accepts http/https/mailto/relative', () => {
    expect(isSafeLinkUrl('https://a.com')).toBe(true);
    expect(isSafeLinkUrl('http://a.com')).toBe(true);
    expect(isSafeLinkUrl('mailto:a@b.com')).toBe(true);
    expect(isSafeLinkUrl('/relative/path')).toBe(true);
  });

  it('rejects javascript:/vbscript:/data: including obfuscated', () => {
    expect(isSafeLinkUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeLinkUrl('vbscript:msgbox')).toBe(false);
    expect(isSafeLinkUrl('data:text/html,<script>')).toBe(false);
    expect(isSafeLinkUrl('java\tscript:alert(1)')).toBe(false);
    expect(isSafeLinkUrl('  JavaScript:alert(1)')).toBe(false);
  });
});

describe('chat-markdown / hasChatMarkdown', () => {
  it('detects any of the five marks and returns false for plain text', () => {
    expect(hasChatMarkdown('hello world')).toBe(false);
    expect(hasChatMarkdown('a *bold* b')).toBe(true);
    expect(hasChatMarkdown('a _i_ b')).toBe(true);
    expect(hasChatMarkdown('a `c` b')).toBe(true);
    expect(hasChatMarkdown('a [t](u) b')).toBe(true);
  });
});

describe('chat-markdown / chatHtmlToMarkdown (edit round-trip)', () => {
  it('reverses each mark back to its markdown source', () => {
    expect(chatHtmlToMarkdown('<strong>bold</strong>')).toBe('*bold*');
    expect(chatHtmlToMarkdown('<em>italic</em>')).toBe('_italic_');
    expect(chatHtmlToMarkdown('<s>strike</s>')).toBe('~strike~');
    expect(chatHtmlToMarkdown('<code>code</code>')).toBe('`code`');
    expect(chatHtmlToMarkdown('<a href="https://example.com">docs</a>')).toBe(
      '[docs](https://example.com)',
    );
    expect(chatHtmlToMarkdown('line one<br>line two')).toBe('line one\nline two');
  });

  it('round-trips markdown -> html -> markdown for a mixed message', () => {
    const md = 'hey *team*, see [docs](https://example.com) and `run()` now';
    expect(chatHtmlToMarkdown(chatMarkdownToHtml(md))).toBe(md);
  });

  it('restores escaped characters to literal text (inverse of escape-first)', () => {
    expect(chatHtmlToMarkdown(chatMarkdownToHtml('<b> & "x"'))).toBe('<b> & "x"');
  });
});

describe('chat-markdown / Slack-style flanking (typed markdown)', () => {
  it('formats a marker that hugs a word (Slack parity for typed markdown)', () => {
    expect(chatMarkdownToHtml('this is *bold* text')).toBe('this is <strong>bold</strong> text');
    expect(chatMarkdownToHtml('an _italic_ word')).toBe('an <em>italic</em> word');
    expect(chatMarkdownToHtml('a ~struck~ word')).toBe('a <s>struck</s> word');
    expect(hasChatMarkdown('type *bold* here')).toBe(true);
  });

  it('leaves maths and identifiers literal (no false positives)', () => {
    expect(chatMarkdownToHtml('2 * 3 * 4')).toBe('2 * 3 * 4');
    expect(chatMarkdownToHtml('snake_case_var')).toBe('snake_case_var');
    expect(chatMarkdownToHtml('my_file_name.txt')).toBe('my_file_name.txt');
    expect(chatMarkdownToHtml('a*b*c mid word')).toBe('a*b*c mid word');
    expect(hasChatMarkdown('2 * 3 * 4')).toBe(false);
    expect(hasChatMarkdown('snake_case_var')).toBe(false);
    expect(hasChatMarkdown('a*b*c')).toBe(false);
  });
});

describe('chat-markdown / block syntax (slash-menu commands)', () => {
  it('renders headings 1–3 with inline marks applied inside', () => {
    expect(chatMarkdownToHtml('# Title')).toBe('<h1>Title</h1>');
    expect(chatMarkdownToHtml('## Sub *bold*')).toBe('<h2>Sub <strong>bold</strong></h2>');
    expect(chatMarkdownToHtml('### Deep')).toBe('<h3>Deep</h3>');
    // Four hashes / no space / empty heading stay literal.
    expect(chatMarkdownToHtml('#### nope')).toBe('#### nope');
    expect(chatMarkdownToHtml('#nope')).toBe('#nope');
    expect(chatMarkdownToHtml('# ')).toBe('# ');
  });

  it('groups consecutive bullet lines into one <ul>', () => {
    expect(chatMarkdownToHtml('- one\n- two\n* three')).toBe(
      '<ul><li>one</li><li>two</li><li>three</li></ul>',
    );
  });

  it('renders a numbered list only when the run starts at 1., renumbering from 1', () => {
    expect(chatMarkdownToHtml('1. first\n2. second')).toBe(
      '<ol><li>first</li><li>second</li></ol>',
    );
    // Prose starting mid-count stays literal so "2. see item" is never renumbered.
    expect(chatMarkdownToHtml('2. see item')).toBe('2. see item');
  });

  it('groups consecutive quote lines into one blockquote with <br> between lines', () => {
    expect(chatMarkdownToHtml('> a\n> b')).toBe('<blockquote>a<br>b</blockquote>');
  });

  it('renders --- alone on a line as a divider', () => {
    expect(chatMarkdownToHtml('above\n---\nbelow')).toBe('above<hr>below');
    expect(chatMarkdownToHtml('a -- b')).toBe('a -- b');
  });

  it('renders fenced code literally — no inline marks, newlines preserved', () => {
    expect(chatMarkdownToHtml('```\nconst a = *x*;\nb()\n```')).toBe(
      '<pre><code>const a = *x*;\nb()</code></pre>',
    );
    // An unclosed fence swallows the rest of the message.
    expect(chatMarkdownToHtml('```js\ncode')).toBe('<pre><code>code</code></pre>');
  });

  it('escapes raw HTML inside every block type', () => {
    expect(chatMarkdownToHtml('# <script>x</script>')).toBe(
      '<h1>&lt;script&gt;x&lt;/script&gt;</h1>',
    );
    expect(chatMarkdownToHtml('```\n<script>x</script>\n```')).toBe(
      '<pre><code>&lt;script&gt;x&lt;/script&gt;</code></pre>',
    );
  });

  it('keeps plain runs around blocks byte-identical to the legacy transformer', () => {
    expect(chatMarkdownToHtml('hello\n# Title\nworld')).toBe('hello<h1>Title</h1>world');
    expect(chatMarkdownToHtml('a\n\nb')).toBe('a<br><br>b');
  });

  it('hasChatMarkdown detects block markers at line start only', () => {
    expect(hasChatMarkdown('# heading')).toBe(true);
    expect(hasChatMarkdown('text\n- item')).toBe(true);
    expect(hasChatMarkdown('1. item')).toBe(true);
    expect(hasChatMarkdown('> quote')).toBe(true);
    expect(hasChatMarkdown('---')).toBe(true);
    expect(hasChatMarkdown('```')).toBe(true);
    expect(hasChatMarkdown('not # a heading')).toBe(false);
    expect(hasChatMarkdown('score was 3 - 2')).toBe(false);
    expect(hasChatMarkdown('2. see item')).toBe(false);
  });

  it('round-trips every block through chatHtmlToMarkdown for editing', () => {
    const cases = [
      '# Title',
      '## Sub',
      '### Deep',
      '- one\n- two',
      '1. first\n2. second',
      '> a\n> b',
      'above\n---\nbelow',
      '```\ncode *here*\nline2\n```',
      'intro\n# Title\n- a\n- b\ntail',
      '# A\n## B',
    ];
    for (const md of cases) {
      expect(chatHtmlToMarkdown(chatMarkdownToHtml(md))).toBe(md);
    }
  });

  it('never collapses real blank lines when reversing (placeholder only)', () => {
    expect(chatHtmlToMarkdown('a<br><br><br>b')).toBe('a\n\n\nb');
  });
});
