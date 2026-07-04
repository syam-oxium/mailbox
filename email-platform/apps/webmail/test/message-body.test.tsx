import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MessageBody } from '@app/components/message-body';
import { expectNoA11yViolations } from './axe';

const LEAD = '<p>Thanks, that works for me.</p>';
const SHOW = 'Show quoted text';
const HIDE = 'Hide quoted text';

describe('MessageBody quote collapsing (UI-THREAD)', () => {
  it('detects a <blockquote> boundary and hides quoted history behind a capsule', () => {
    render(
      <MessageBody
        html={`${LEAD}<blockquote><p>Earlier message text</p></blockquote>`}
        collapseQuotes
      />,
    );
    expect(screen.getByText('Thanks, that works for me.')).toBeInTheDocument();
    expect(screen.queryByText('Earlier message text')).toBeNull(); // hidden until expanded
    expect(screen.getByRole('button', { name: SHOW })).toBeInTheDocument();
  });

  it('detects an "On ... wrote:" boundary', () => {
    render(
      <MessageBody
        html={`${LEAD}<p>On Mon, Jan 1, 2024, Alice wrote:</p><p>Original body</p>`}
        collapseQuotes
      />,
    );
    expect(screen.queryByText('Original body')).toBeNull();
    expect(screen.getByRole('button', { name: SHOW })).toBeInTheDocument();
  });

  it('detects a NESTED Gmail reply (wrapper div + blockquote below the "wrote:" line)', () => {
    // Real Gmail shape: the quote is nested in wrapper divs, not a top-level sibling.
    const html =
      `<div dir="ltr"><p>Thanks, that works for me.</p></div>` +
      `<div><div>On Sat, Jul 4, 2026 at 5:07 AM &lt;syam@oxium.org&gt; wrote:</div>` +
      `<blockquote><p>The original quoted message</p></blockquote></div>`;
    render(<MessageBody html={html} collapseQuotes />);
    expect(screen.getByText('Thanks, that works for me.')).toBeInTheDocument();
    expect(screen.queryByText('The original quoted message')).toBeNull();
    expect(screen.getByRole('button', { name: SHOW })).toBeInTheDocument();
  });

  it('detects a Zoho reply ("---- On ... wrote ----", no colon, dashes)', () => {
    const html =
      `<div>Sounds good.</div>` +
      `<div>---- On Sat, 04 Jul 2026 03:17:42 +0530 syam@oxium.org wrote ----<br><br>` +
      `<blockquote><p>Zoho original body</p></blockquote></div>`;
    render(<MessageBody html={html} collapseQuotes />);
    expect(screen.getByText('Sounds good.')).toBeInTheDocument();
    expect(screen.queryByText('Zoho original body')).toBeNull();
    expect(screen.getByRole('button', { name: SHOW })).toBeInTheDocument();
  });

  it('renders no capsule when there is no quote boundary', () => {
    render(<MessageBody html={`${LEAD}<p>Just more of my own text.</p>`} collapseQuotes />);
    expect(screen.getByText('Just more of my own text.')).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('does not hide the whole body when it is entirely a quote (no lead)', () => {
    render(
      <MessageBody html={`<blockquote><p>Only quoted text</p></blockquote>`} collapseQuotes />,
    );
    expect(screen.getByText('Only quoted text')).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('toggles the quoted block open and closed via the capsule', () => {
    render(
      <MessageBody
        html={`${LEAD}<blockquote><p>Earlier message text</p></blockquote>`}
        collapseQuotes
      />,
    );
    const toggle = screen.getByRole('button', { name: SHOW });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(toggle);
    expect(screen.getByText('Earlier message text')).toBeInTheDocument();
    const openToggle = screen.getByRole('button', { name: HIDE });
    expect(openToggle).toHaveAttribute('aria-expanded', 'true');

    fireEvent.click(openToggle);
    expect(screen.queryByText('Earlier message text')).toBeNull();
  });

  it('shows everything with no capsule when collapseQuotes is false', () => {
    render(
      <MessageBody
        html={`${LEAD}<blockquote><p>Earlier message text</p></blockquote>`}
        collapseQuotes={false}
      />,
    );
    expect(screen.getByText('Thanks, that works for me.')).toBeInTheDocument();
    expect(screen.getByText('Earlier message text')).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('has no accessibility violations when collapsed and when expanded', async () => {
    const { container } = render(
      <MessageBody
        html={`${LEAD}<blockquote><p>Earlier message text</p></blockquote>`}
        collapseQuotes
      />,
    );
    await expectNoA11yViolations(container);
    fireEvent.click(screen.getByRole('button', { name: SHOW }));
    await expectNoA11yViolations(container);
  });
});
