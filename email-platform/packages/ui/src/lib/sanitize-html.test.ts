import { describe, it, expect } from 'vitest';
import { sanitizeEmailHtml } from './sanitize-html';

/**
 * Sanitizer coverage for the rich-text toolbar output (UI-THREAD-002 / UI-RISK-07). The toolbar now
 * emits tables, horizontal rules, sub/sup, alignment, and a strict set of inline styles (text/
 * highlight colour, alignment, font family, font size). These tests prove the allowed constructs
 * survive while every malicious variant is stripped.
 */
describe('sanitizeEmailHtml — structural allowlist', () => {
  it('keeps tables, rows, cells, hr, sub and sup', () => {
    const html = sanitizeEmailHtml(
      '<table><thead><tr><th>H</th></tr></thead><tbody><tr><td>c</td></tr></tbody></table><hr><p>x<sub>2</sub><sup>n</sup></p>',
    );
    expect(html).toContain('<table>');
    expect(html).toContain('<thead>');
    expect(html).toContain('<th>');
    expect(html).toContain('<td>');
    expect(html).toContain('<hr>');
    expect(html).toContain('<sub>');
    expect(html).toContain('<sup>');
  });

  it('keeps a valid align attribute and drops an invalid one', () => {
    expect(sanitizeEmailHtml('<td align="center">c</td>')).toContain('align="center"');
    expect(sanitizeEmailHtml('<td align="expression(alert(1))">c</td>')).not.toContain('align=');
  });
});

describe('sanitizeEmailHtml — inline style allowlist', () => {
  it('keeps allowed colour, background, alignment, font-family and font-size', () => {
    const html = sanitizeEmailHtml(
      '<span style="color: #ff0000; background-color: rgb(255,255,0); font-family: Arial; font-size: 18px; text-align: center">hi</span>',
    );
    expect(html).toContain('color: #ff0000');
    expect(html).toContain('background-color: rgb(255,255,0)');
    expect(html).toContain('font-family: Arial');
    expect(html).toContain('font-size: 18px');
    expect(html).toContain('text-align: center');
  });

  it('keeps named font-size keywords and named colours', () => {
    expect(sanitizeEmailHtml('<p style="font-size: large">x</p>')).toContain('font-size: large');
    expect(sanitizeEmailHtml('<p style="color: red">x</p>')).toContain('color: red');
  });

  it('strips url(), expression(), position, behavior and unknown properties', () => {
    const malicious =
      '<span style="background-color: url(javascript:alert(1)); color: expression(alert(2)); position: fixed; behavior: url(#x); width: 9999px">x</span>';
    const html = sanitizeEmailHtml(malicious);
    expect(html).not.toContain('url(');
    expect(html).not.toContain('expression');
    expect(html).not.toContain('position');
    expect(html).not.toContain('behavior');
    expect(html).not.toContain('9999px');
    // With no surviving declaration the style attribute is omitted entirely.
    expect(html).not.toContain('style=');
  });

  it('rejects a non-allowlisted font-family (could exfiltrate via a crafted name)', () => {
    const html = sanitizeEmailHtml('<span style="font-family: \'Evil\', url(x)">x</span>');
    expect(html).not.toContain('font-family');
    expect(html).not.toContain('Evil');
  });

  it('rejects a non-px, non-keyword font-size', () => {
    expect(sanitizeEmailHtml('<span style="font-size: 5em">x</span>')).not.toContain('font-size');
    expect(sanitizeEmailHtml('<span style="font-size: 99pt">x</span>')).not.toContain('font-size');
  });

  it('only allows style on styleable tags, dropping it from others', () => {
    // <a> is not in STYLE_TAGS, so its style is dropped even if the value would be valid.
    expect(sanitizeEmailHtml('<a href="https://x.com" style="color: red">x</a>')).not.toContain(
      'style=',
    );
  });

  it('still strips event handlers and javascript: urls alongside the new features', () => {
    const html = sanitizeEmailHtml(
      '<p onmouseover="alert(1)" style="color: red"><img src="javascript:alert(2)" onerror="steal()">t</p>',
    );
    expect(html).not.toContain('onmouseover');
    expect(html).not.toContain('onerror');
    expect(html).not.toContain('javascript:');
    expect(html).toContain('color: red');
  });
});

describe('sanitizeEmailHtml — inline images (UI inline-image support)', () => {
  it('keeps an https image with alt and drops it losing nothing dangerous', () => {
    const html = sanitizeEmailHtml('<img src="https://cdn.example.com/logo.png" alt="Logo">');
    expect(html).toContain('src="https://cdn.example.com/logo.png"');
    expect(html).toContain('alt="Logo"');
  });

  it('keeps a cid: reference (inline attachment) intact', () => {
    const html = sanitizeEmailHtml('<img src="cid:abc123@mail" alt="inline">');
    expect(html).toContain('src="cid:abc123@mail"');
  });

  it('keeps a relative attachment-serving URL (post cid rewrite)', () => {
    const html = sanitizeEmailHtml('<img src="/api/attachments/msg_1/att_2" alt="x">');
    expect(html).toContain('src="/api/attachments/msg_1/att_2"');
  });

  it('keeps a relative /api/images/<id> URL (device-uploaded editor image)', () => {
    const html = sanitizeEmailHtml('<img src="/api/images/att_x" alt="">');
    expect(html).toContain('src="/api/images/att_x"');
  });

  it('keeps a small data:image/png but strips its dimensions unless numeric', () => {
    const html = sanitizeEmailHtml(
      '<img src="data:image/png;base64,iVBORw0KGgo=" width="120" height="80" alt="a">',
    );
    expect(html).toContain('src="data:image/png');
    expect(html).toContain('width="120"');
    expect(html).toContain('height="80"');
  });

  it('accepts data:image jpeg/gif/webp subtypes', () => {
    expect(sanitizeEmailHtml('<img src="data:image/jpeg;base64,AAAA" alt="a">')).toContain(
      'data:image/jpeg',
    );
    expect(sanitizeEmailHtml('<img src="data:image/gif;base64,AAAA" alt="a">')).toContain(
      'data:image/gif',
    );
    expect(sanitizeEmailHtml('<img src="data:image/webp;base64,AAAA" alt="a">')).toContain(
      'data:image/webp',
    );
  });

  it('rejects onerror, javascript:, vbscript:, and data:text/html on <img>', () => {
    expect(sanitizeEmailHtml('<img src=x onerror=alert(1)>')).not.toContain('onerror');
    expect(sanitizeEmailHtml('<img src="javascript:alert(1)" alt="a">')).not.toContain(
      'javascript:',
    );
    expect(sanitizeEmailHtml('<img src="vbscript:msgbox(1)" alt="a">')).not.toContain('vbscript:');
    expect(sanitizeEmailHtml('<img src="data:text/html,<script>" alt="a">')).not.toContain(
      'data:text/html',
    );
  });

  it('rejects a non-image data: URI (e.g. svg+xml) on <img>', () => {
    const html = sanitizeEmailHtml('<img src="data:image/svg+xml,<svg onload=alert(1)>" alt="a">');
    expect(html).not.toContain('data:image/svg+xml');
    expect(html).not.toContain('src=');
  });

  it('rejects a data:image URI larger than the ~2MB cap', () => {
    const big = 'A'.repeat(3 * 1024 * 1024);
    const html = sanitizeEmailHtml(`<img src="data:image/png;base64,${big}" alt="a">`);
    expect(html).not.toContain('data:image/png');
    expect(html).not.toContain('src=');
  });

  it('drops non-numeric width/height on <img>', () => {
    const html = sanitizeEmailHtml(
      '<img src="https://x/y.png" width="100px" height="expression(alert(1))" alt="a">',
    );
    expect(html).not.toContain('width=');
    expect(html).not.toContain('height=');
  });

  it('strips srcset on <img> (not validated)', () => {
    const html = sanitizeEmailHtml(
      '<img src="https://x/y.png" srcset="javascript:alert(1)" alt="a">',
    );
    expect(html).not.toContain('srcset');
  });

  it('keeps a validated style subset (max-width/width/height) on <img> and drops the rest', () => {
    const html = sanitizeEmailHtml(
      '<img src="https://x/y.png" style="max-width: 100%; width: 200px; height: 150px; position: fixed" alt="a">',
    );
    expect(html).toContain('max-width: 100%');
    expect(html).toContain('width: 200px');
    expect(html).toContain('height: 150px');
    expect(html).not.toContain('position');
  });

  it('drops a url()/expression() style value on <img>', () => {
    const html = sanitizeEmailHtml(
      '<img src="https://x/y.png" style="width: url(javascript:alert(1)); max-width: expression(x)" alt="a">',
    );
    expect(html).not.toContain('url(');
    expect(html).not.toContain('expression');
    expect(html).not.toContain('style=');
  });
});
