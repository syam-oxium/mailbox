import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { sanitizeEmailHtml } from '@email-platform/ui';
import { SafeHtml } from '@app/components/safe-html';
import { expectNoA11yViolations } from './axe';

describe('sanitizeEmailHtml (UI-THREAD-002 / UI-RISK-07)', () => {
  it('removes script elements and their content', () => {
    const out = sanitizeEmailHtml('<p>Hi</p><script>alert(1)</script>');
    expect(out).toContain('<p>Hi</p>');
    expect(out.toLowerCase()).not.toContain('script');
    expect(out).not.toContain('alert(1)');
  });

  it('strips inline event handlers and javascript: URLs', () => {
    const out = sanitizeEmailHtml('<a href="javascript:steal()" onclick="x()">click</a>');
    expect(out.toLowerCase()).not.toContain('onclick');
    expect(out.toLowerCase()).not.toContain('javascript:');
    expect(out).toContain('click');
  });

  it('removes iframes, objects, embeds, style and form controls', () => {
    const out = sanitizeEmailHtml(
      '<iframe src="evil"></iframe><object></object><embed><style>body{}</style><form><input></form><p>ok</p>',
    );
    expect(out).toBe('<p>ok</p>');
  });

  it('keeps safe links, images with alt, and adds rel on links', () => {
    const out = sanitizeEmailHtml(
      '<a href="https://example.com">site</a><img src="https://x/y.png" alt="logo">',
    );
    expect(out).toContain('href="https://example.com"');
    expect(out).toContain('rel="noopener noreferrer nofollow"');
    expect(out).toContain('alt="logo"');
  });

  it('allows data:image but blocks other data: URLs', () => {
    expect(sanitizeEmailHtml('<img src="data:image/png;base64,AAAA" alt="a">')).toContain(
      'src="data:image/png',
    );
    expect(sanitizeEmailHtml('<img src="data:text/html,<script>" alt="a">')).not.toContain(
      'data:text/html',
    );
  });

  it('renders sanitised markup inline (reading order preserved) with no a11y violations', async () => {
    const { container } = render(
      <SafeHtml html={'<h2>Quote</h2><p>Body <b>bold</b></p><script>x()</script>'} />,
    );
    expect(container.querySelector('h2')?.textContent).toBe('Quote');
    expect(container.querySelector('script')).toBeNull();
    await expectNoA11yViolations(container);
  });
});
