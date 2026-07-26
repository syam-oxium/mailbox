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
      '<span style="background-color: url(javascript:alert(1)); color: expression(alert(2)); position: fixed; behavior: url(#x); z-index: 9999; opacity: 0">x</span>';
    const html = sanitizeEmailHtml(malicious);
    expect(html).not.toContain('url(');
    expect(html).not.toContain('expression');
    expect(html).not.toContain('position');
    expect(html).not.toContain('behavior');
    expect(html).not.toContain('z-index');
    expect(html).not.toContain('opacity');
    // With no surviving declaration the style attribute is omitted entirely.
    expect(html).not.toContain('style=');
  });

  it('keeps modern font stacks but rejects families carrying payload characters', () => {
    // A font NAME cannot execute; parens/backslashes/semicolons (url(), expression(), declaration
    // smuggling) are what must never appear.
    expect(
      sanitizeEmailHtml(
        '<span style="font-family: Inter, -apple-system, \'Segoe UI\', Roboto, sans-serif">x</span>',
      ),
    ).toContain("font-family: Inter, -apple-system, 'Segoe UI', Roboto, sans-serif");
    expect(sanitizeEmailHtml('<span style="font-family: \'Evil\', url(x)">x</span>')).not.toContain(
      'font-family',
    );
    expect(
      sanitizeEmailHtml('<span style="font-family: Arial\\3b color:red">x</span>'),
    ).not.toContain('font-family');
  });

  it('accepts absolute/root-relative font sizes, rejecting compounding and unknown units', () => {
    expect(sanitizeEmailHtml('<span style="font-size: 12pt">x</span>')).toContain(
      'font-size: 12pt',
    );
    expect(sanitizeEmailHtml('<span style="font-size: 1.5rem">x</span>')).toContain(
      'font-size: 1.5rem',
    );
    // em/% are parent-relative (compounding — see the CSS-bomb regression test below).
    expect(sanitizeEmailHtml('<span style="font-size: 5em">x</span>')).not.toContain('font-size');
    expect(sanitizeEmailHtml('<span style="font-size: 10vw">x</span>')).not.toContain('font-size');
    expect(sanitizeEmailHtml('<span style="font-size: 5ch">x</span>')).not.toContain('font-size');
  });

  it('allows validated style on every rendered tag (Gmail model), still scrubbing bad values', () => {
    expect(sanitizeEmailHtml('<h1 style="color: red">x</h1>')).toContain('color: red');
    expect(sanitizeEmailHtml('<h1 style="position: fixed">x</h1>')).not.toContain('style=');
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

describe('sanitizeEmailHtml — transactional email fidelity (CTA buttons, preheaders)', () => {
  // The shape Framer/React-Email/Postmark templates use for their "Verify" call-to-action.
  const CTA =
    '<a href="https://api.framer.com/verify?token=x" target="_blank" ' +
    'style="background-color:#0099ff;border-radius:8px;color:#ffffff;display:inline-block;' +
    'padding:12px 20px;text-decoration:none;font-weight:600;line-height:120%">' +
    'Verify email address</a>';

  it('keeps a button-styled anchor: label, href, and its validated styling', () => {
    const html = sanitizeEmailHtml(CTA);
    expect(html).toContain('Verify email address');
    expect(html).toContain('href="https://api.framer.com/verify?token=x"');
    expect(html).toContain('background-color: #0099ff');
    expect(html).toContain('color: #ffffff');
    expect(html).toContain('display: inline-block');
    expect(html).toContain('padding: 12px 20px');
    expect(html).toContain('border-radius: 8px');
    expect(html).toContain('text-decoration: none');
    expect(html).toContain('font-weight: 600');
    expect(html).toContain('line-height: 120%');
  });

  it('forces target="_blank" + safe rel on every hyperlink, ignoring the incoming target', () => {
    expect(sanitizeEmailHtml('<a href="https://x.com" target="my-frame">x</a>')).toContain(
      'target="_blank"',
    );
    expect(sanitizeEmailHtml('<a href="https://x.com" target="my-frame">x</a>')).not.toContain(
      'my-frame',
    );
    expect(sanitizeEmailHtml('<a href="https://x.com">x</a>')).toContain(
      'rel="noopener noreferrer nofollow"',
    );
    // No href, no target/rel.
    expect(sanitizeEmailHtml('<a>x</a>')).toBe('<a>x</a>');
  });

  it('strips camouflage styling from links that are not button-shaped (anti-phishing)', () => {
    // Without a background-color a link may NOT drop its default affordance — a sender could
    // otherwise disguise a link as plain body text.
    const html = sanitizeEmailHtml(
      '<a href="https://evil.example/x" style="color:#000000;text-decoration:none;font-weight:400">account settings</a>',
    );
    expect(html).not.toContain('style=');
    expect(html).toContain('href="https://evil.example/x"');
    // Non-affordance styling (padding) survives; the camouflage props are dropped selectively.
    const padded = sanitizeEmailHtml(
      '<a href="https://x.com" style="padding:4px;color:#000000">x</a>',
    );
    expect(padded).toContain('padding: 4px');
    expect(padded).not.toContain('color');
  });

  it('unwraps <button> and <form> keeping their text (CTA labels must not vanish)', () => {
    expect(sanitizeEmailHtml('<button class="cta">Verify email</button>')).toBe('Verify email');
    expect(sanitizeEmailHtml('<form action="https://x.com"><p>inner</p></form>')).toBe(
      '<p>inner</p>',
    );
  });

  it('keeps display:none so preheader/preview text stays hidden', () => {
    const html = sanitizeEmailHtml(
      '<div style="display:none;max-height:0px">Please verify your email address</div>',
    );
    expect(html).toContain('display: none');
    expect(html).toContain('max-height: 0px');
  });

  it('rejects unlisted display values and dangerous values in the new properties', () => {
    expect(sanitizeEmailHtml('<div style="display:flex">x</div>')).not.toContain('display');
    expect(sanitizeEmailHtml('<a href="https://x" style="padding:url(a)">x</a>')).not.toContain(
      'padding',
    );
    expect(sanitizeEmailHtml('<div style="padding:12vw">x</div>')).not.toContain('padding');
    expect(sanitizeEmailHtml('<div style="font-weight:950">x</div>')).not.toContain('font-weight');
    expect(sanitizeEmailHtml('<div style="line-height:expression(1)">x</div>')).not.toContain(
      'line-height',
    );
    expect(sanitizeEmailHtml('<div style="max-width:calc(1px)">x</div>')).not.toContain(
      'max-width',
    );
  });

  it('keeps legacy table presentation attributes with validated values', () => {
    const html = sanitizeEmailHtml(
      '<table bgcolor="#f4f4f4" cellpadding="0" cellspacing="0" border="0" width="600">' +
        '<tr><td bgcolor="#0099ff" valign="middle">c</td></tr></table>',
    );
    expect(html).toContain('bgcolor="#f4f4f4"');
    expect(html).toContain('cellpadding="0"');
    expect(html).toContain('cellspacing="0"');
    expect(html).toContain('bgcolor="#0099ff"');
    expect(html).toContain('valign="middle"');
    expect(html).toContain('width="600"');
  });

  it('rejects malicious values in legacy presentation attributes', () => {
    expect(sanitizeEmailHtml('<td bgcolor="url(javascript:x)">c</td>')).not.toContain('bgcolor');
    expect(sanitizeEmailHtml('<td valign="expression(x)">c</td>')).not.toContain('valign');
    expect(sanitizeEmailHtml('<table cellpadding="1px)">x</table>')).not.toContain('cellpadding');
  });

  it('keeps <center> (legacy email layout) with its content', () => {
    expect(sanitizeEmailHtml('<center><p>x</p></center>')).toBe('<center><p>x</p></center>');
  });
});

describe('sanitizeEmailHtml — real-world transactional templates (Gmail-benchmark CSS)', () => {
  it('React-Email canonical button: label, colours, padding and sizing all survive', () => {
    // The exact markup shape @react-email/components <Button> emits (Framer, Vercel, Resend, …).
    const html = sanitizeEmailHtml(
      '<a href="https://api.framer.com/verify?t=x" target="_blank" ' +
        'style="line-height:100%;text-decoration:none;display:inline-block;max-width:100%;' +
        'mso-padding-alt:0px;background-color:rgb(15,15,15);border-radius:8px;' +
        'color:rgb(255,255,255);font-size:14px;font-weight:600;padding:12px 20px 12px 20px">' +
        '<span style="max-width:100%;display:inline-block;line-height:120%;mso-text-raise:9px">' +
        'Verify email address</span></a>',
    );
    expect(html).toContain('Verify email address');
    expect(html).toContain('background-color: rgb(15,15,15)');
    expect(html).toContain('color: rgb(255,255,255)');
    expect(html).toContain('padding: 12px 20px 12px 20px');
    expect(html).toContain('font-size: 14px');
    expect(html).toContain('border-radius: 8px');
    // The mso-* Outlook-only props are silently dropped, the rest of the declaration survives.
    expect(html).not.toContain('mso-');
    // The label span keeps its display so the button gets its height.
    expect(html).toContain('display: inline-block');
  });

  it('font-size:0 wrapper + font shorthand reset: the label must stay visible', () => {
    // Table emails collapse whitespace with font-size:0 on the cell and restore text with the
    // `font` shorthand — if the shorthand is dropped, the CTA label renders at 0px (invisible).
    const html = sanitizeEmailHtml(
      '<td style="font-size:0px"><a href="https://x.com/v" ' +
        'style="background:#0067f5;border-radius:6px;display:inline-block;padding:10px 18px">' +
        '<span style="font:600 14px/1.2 Arial, sans-serif;color:#ffffff">Verify email address</span>' +
        '</a></td>',
    );
    expect(html).toContain('font: 600 14px/1.2 Arial, sans-serif');
    expect(html).toContain('background: #0067f5');
    expect(html).toContain('color: #ffffff');
  });

  it('background shorthand counts as button-shaped for the link-affordance rule', () => {
    const html = sanitizeEmailHtml(
      '<a href="https://x.com" style="background:#000000;color:#ffffff;text-decoration:none">Go</a>',
    );
    expect(html).toContain('color: #ffffff');
    expect(html).toContain('text-decoration: none');
  });

  it('card/table layout: borders, margins, width and vertical alignment survive', () => {
    const html = sanitizeEmailHtml(
      '<div style="margin:0 auto;max-width:600px;width:100%">' +
        '<table style="width:100%;border-collapse:collapse;border-spacing:0">' +
        '<tr><td style="border:1px solid #e6e6e6;vertical-align:top;width:50%;height:40px">L</td>' +
        '</tr></table></div>',
    );
    expect(html).toContain('margin: 0 auto');
    expect(html).toContain('max-width: 600px');
    expect(html).toContain('border-collapse: collapse');
    expect(html).toContain('border: 1px solid #e6e6e6');
    expect(html).toContain('vertical-align: top');
    expect(html).toContain('height: 40px');
  });

  it('typography extras: letter-spacing (incl. negative), text-transform, font-style, rem sizes', () => {
    const html = sanitizeEmailHtml(
      '<h2 style="letter-spacing:-0.5px;text-transform:uppercase;font-style:italic;font-size:1.5rem">T</h2>',
    );
    expect(html).toContain('letter-spacing: -0.5px');
    expect(html).toContain('text-transform: uppercase');
    expect(html).toContain('font-style: italic');
    expect(html).toContain('font-size: 1.5rem');
  });

  it('legacy <font> tag keeps validated color/face/size', () => {
    const html = sanitizeEmailHtml('<font color="#333333" face="Arial" size="3">legacy</font>');
    expect(html).toContain('<font color="#333333" face="Arial" size="3">');
    expect(sanitizeEmailHtml('<font color="url(x)" size="9">x</font>')).toBe('<font>x</font>');
  });

  it('CTA label stays visible when a font-size:0 wrapper is reset with a MODERN font stack', () => {
    // The production failure: Framer's button restored its label with `font: … Inter, …` inside a
    // `font-size:0` cell. A web-safe-name allowlist rejected the stack, killing the whole shorthand,
    // so the label inherited 0px and the button rendered as an empty pill.
    const html = sanitizeEmailHtml(
      '<td style="font-size:0px"><a href="https://api.framer.com/v?t=x" ' +
        'style="background-color:#0099ff;border-radius:6px;display:inline-block;padding:12px 20px">' +
        '<span style="font:600 14px/1.2 Inter, -apple-system, BlinkMacSystemFont, sans-serif;color:#ffffff">' +
        'Verify email address</span></a></td>',
    );
    expect(html).toContain('Verify email address');
    expect(html).toContain(
      'font: 600 14px/1.2 Inter, -apple-system, BlinkMacSystemFont, sans-serif',
    );
  });

  it('hides preheader text that uses max-height:0 + overflow:hidden (no display:none)', () => {
    // The other production symptom: preview text rendered as a duplicated first line because
    // `overflow` was unsupported, so `max-height: 0` never clipped it.
    const html = sanitizeEmailHtml(
      '<div style="font-size:1px;line-height:1px;max-height:0px;overflow:hidden;color:#ffffff">' +
        'Please verify your email address</div>',
    );
    expect(html).toContain('overflow: hidden');
    expect(html).toContain('max-height: 0px');
  });

  it('an invisible background does not qualify a link as button-shaped (camouflage bypass)', () => {
    // Declaring transparent / zero-alpha fill must NOT unlock the affordance-removing properties —
    // otherwise "add background-color:transparent" is a one-line phishing bypass.
    for (const bg of ['transparent', 'rgba(0,0,0,0)', 'rgba(255, 255, 255, 0.0)']) {
      const html = sanitizeEmailHtml(
        `<a href="https://evil.example/x" style="background-color:${bg};color:#000000;text-decoration:none;font-weight:400">account settings</a>`,
      );
      // The text colour and underline removal are stripped; only the (invisible) fill remains.
      expect(html, bg).not.toContain('color: #000000');
      expect(html, bg).not.toContain('text-decoration');
      expect(html, bg).not.toContain('font-weight');
    }
    // A real, opaque fill still qualifies.
    expect(
      sanitizeEmailHtml(
        '<a href="https://x.com" style="background-color:rgba(0,0,0,1);color:#ffffff;text-decoration:none">Go</a>',
      ),
    ).toContain('text-decoration: none');
  });

  it('the font shorthand cannot smuggle weight past the link-affordance rule', () => {
    const html = sanitizeEmailHtml(
      '<a href="https://evil.example/x" style="font:bold 14px Arial">account settings</a>',
    );
    expect(html).not.toContain('font:');
  });

  it('clamps vertical-align so it cannot displace content over unrelated message parts', () => {
    expect(sanitizeEmailHtml('<span style="vertical-align:-4px">x</span>')).toContain(
      'vertical-align: -4px',
    );
    expect(sanitizeEmailHtml('<span style="vertical-align:-999px">x</span>')).not.toContain(
      'vertical-align',
    );
    expect(sanitizeEmailHtml('<span style="vertical-align:400px">x</span>')).not.toContain(
      'vertical-align',
    );
  });

  it('rejects compounding font-size units (nested em/% "CSS bomb" hangs the renderer)', () => {
    // em and % are parent-relative, so nesting multiplies without bound.
    expect(sanitizeEmailHtml('<div style="font-size:10em">x</div>')).not.toContain('font-size');
    expect(sanitizeEmailHtml('<div style="font-size:900%">x</div>')).not.toContain('font-size');
    // Root-relative and absolute units cannot compound and stay allowed.
    expect(sanitizeEmailHtml('<div style="font-size:1.5rem">x</div>')).toContain(
      'font-size: 1.5rem',
    );
    expect(sanitizeEmailHtml('<div style="font-size:12pt">x</div>')).toContain('font-size: 12pt');
    // em stays usable where it cannot compound (basis is the now-bounded font-size).
    expect(sanitizeEmailHtml('<div style="margin:1em;width:20em">x</div>')).toContain(
      'width: 20em',
    );
  });

  it('rejects a malformed font shorthand with extra slash segments', () => {
    expect(sanitizeEmailHtml('<p style="font:14px/1.2/1.3 Arial">x</p>')).not.toContain('font:');
  });

  it('never admits overlay/exfil primitives even in the widened set', () => {
    const html = sanitizeEmailHtml(
      '<div style="margin:-100px 0;background:url(https://evil/x);border:1px solid url(#a);' +
        'width:calc(100vw);float:left;position:absolute;z-index:99">x</div>',
    );
    expect(html).toBe('<div>x</div>');
  });
});

describe('sanitizeEmailHtml — literal ">" inside attribute values (tag-truncation regression)', () => {
  // A raw ">" inside a quoted attribute value used to terminate the tag-rebuild match early,
  // leaking the rest of the tag (`y'">` below) into visible text — garbling/spoofing, not XSS.
  it('does not leak the tag remainder when a quoted style value contains ">"', () => {
    const html = sanitizeEmailHtml('<div style="font-family:\'x>y\'">body</div>');
    expect(html).toBe('<div>body</div>');
  });

  it('preserves a title value containing ">" as an entity, without double-encoding', () => {
    expect(sanitizeEmailHtml('<span title="a > b">t</span>')).toBe(
      '<span title="a &gt; b">t</span>',
    );
    // Already-encoded input passes through untouched (no &amp;gt;).
    expect(sanitizeEmailHtml('<span title="a &gt; b">t</span>')).toBe(
      '<span title="a &gt; b">t</span>',
    );
  });

  it('preserves an href containing ">" and still forces safe rel/target', () => {
    const html = sanitizeEmailHtml('<a href="https://x.com/?q=a>b">link</a>');
    expect(html).toContain('href="https://x.com/?q=a&gt;b"');
    expect(html).toContain('rel="noopener noreferrer nofollow"');
    expect(html).toContain('target="_blank"');
    expect(html).toContain('>link</a>');
  });

  it('handles ">" inside single-quoted attribute values', () => {
    expect(sanitizeEmailHtml("<td title='a>b'>c</td>")).toBe('<td title="a&gt;b">c</td>');
  });

  it('drops a ">"-carrying value on a disallowed attribute without leaking text', () => {
    expect(sanitizeEmailHtml('<div class="a>b">x</div>')).toBe('<div>x</div>');
  });

  it('unquoted attribute values still terminate at ">" (HTML semantics unchanged)', () => {
    expect(sanitizeEmailHtml('<td title=a>b</td>')).toBe('<td title="a">b</td>');
    // An apostrophe inside an unquoted value must not open a quote context.
    expect(sanitizeEmailHtml("<td title=don't>x</td>")).toBe('<td title="don\'t">x</td>');
  });

  it('still independently sanitizes any tag following a ">"-carrying value (no escalation)', () => {
    const html = sanitizeEmailHtml(
      '<div style="a>b"><script>alert(1)</script><b onclick="x()">t</b></div>',
    );
    expect(html).toBe('<div><b>t</b></div>');
  });

  // Malformed (unmatched) quotes must stay confined to their own tag: the quote-tracking pass may
  // never let one runaway quote swallow later, well-formed markup — especially not a CTA link.
  it('confines an unmatched quote to its own tag — later markup and links survive', () => {
    const html = sanitizeEmailHtml(
      '<p>Para 1</p><div title="oops>Para 2 <b>bold</b></div><p>Para 3</p>' +
        '<a href="https://x.com">link</a>',
    );
    expect(html).toContain('Para 2');
    expect(html).toContain('<b>bold</b>');
    expect(html).toContain('Para 3');
    expect(html).toContain('href="https://x.com"');
    expect(html).toContain('>link</a>');
  });

  it('confines two independently malformed quotes — the trailing link still works', () => {
    const html = sanitizeEmailHtml(
      '<div title="a>x <p title="b>y <a href="https://x.com">link</a>',
    );
    expect(html).toContain('x ');
    expect(html).toContain('y ');
    expect(html).toContain('href="https://x.com"');
    expect(html).toContain('>link</a>');
  });

  it('handles an unterminated quote at end of input without swallowing prior content', () => {
    // The malformed trailing tag degrades exactly as before the fix (truncated at its ">"),
    // while everything before it is untouched.
    expect(sanitizeEmailHtml('<p>hi</p><div style="a>b')).toBe('<p>hi</p><div>b');
  });

  it('keeps a legal "<" inside a quoted attribute value intact', () => {
    expect(sanitizeEmailHtml('<span title="a<b">t</span>')).toBe('<span title="a<b">t</span>');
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
