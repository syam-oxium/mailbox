import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MessageBody } from '@app/components/message-body';
import { expectNoA11yViolations } from './axe';

const LEAD = '<p>Thanks, that works for me.</p>';

describe('MessageBody quote collapsing (UI-THREAD)', () => {
  it('detects a <blockquote> boundary and hides quoted history behind a capsule', () => {
    const html = `${LEAD}<blockquote><p>Earlier message text</p></blockquote>`;
    render(<MessageBody html={html} collapseQuotes />);

    expect(screen.getByText('Thanks, that works for me.')).toBeInTheDocument();
    // Quoted content is not rendered until expanded.
    expect(screen.queryByText('Earlier message text')).toBeNull();
    expect(screen.getByRole('button', { name: 'Show trimmed content' })).toBeInTheDocument();
  });

  it('detects an "On ... wrote:" boundary', () => {
    const html = `${LEAD}<p>On Mon, Jan 1, 2024, Alice wrote:</p><p>Original body</p>`;
    render(<MessageBody html={html} collapseQuotes />);

    expect(screen.queryByText('Original body')).toBeNull();
    expect(screen.getByRole('button', { name: 'Show trimmed content' })).toBeInTheDocument();
  });

  it('renders no capsule when there is no quote boundary', () => {
    render(<MessageBody html={`${LEAD}<p>Just more of my own text.</p>`} collapseQuotes />);

    expect(screen.getByText('Just more of my own text.')).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('toggles the quoted block open and closed via the capsule', () => {
    const html = `${LEAD}<blockquote><p>Earlier message text</p></blockquote>`;
    render(<MessageBody html={html} collapseQuotes />);

    const toggle = screen.getByRole('button', { name: 'Show trimmed content' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(toggle);
    expect(screen.getByText('Earlier message text')).toBeInTheDocument();
    const openToggle = screen.getByRole('button', { name: 'Hide trimmed content' });
    expect(openToggle).toHaveAttribute('aria-expanded', 'true');

    fireEvent.click(openToggle);
    expect(screen.queryByText('Earlier message text')).toBeNull();
  });

  it('shows everything with no capsule when collapseQuotes is false', () => {
    const html = `${LEAD}<blockquote><p>Earlier message text</p></blockquote>`;
    render(<MessageBody html={html} collapseQuotes={false} />);

    expect(screen.getByText('Thanks, that works for me.')).toBeInTheDocument();
    expect(screen.getByText('Earlier message text')).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('has no accessibility violations when collapsed and when expanded', async () => {
    const html = `${LEAD}<blockquote><p>Earlier message text</p></blockquote>`;
    const { container } = render(<MessageBody html={html} collapseQuotes />);
    await expectNoA11yViolations(container);

    fireEvent.click(screen.getByRole('button', { name: 'Show trimmed content' }));
    await expectNoA11yViolations(container);
  });
});
