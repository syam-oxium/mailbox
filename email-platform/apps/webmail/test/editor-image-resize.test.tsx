import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { RichTextEditor, sanitizeEmailHtml } from '@email-platform/ui';

/**
 * In-editor aspect-locked image resize in the shared editor: selecting an inserted <img> reveals a
 * "Resize image" handle; resizing writes integer width/height HTML ATTRIBUTES (never "px"), which is
 * exactly the form the email sanitiser keeps. A full pointer-drag is unreliable under jsdom (zeroed
 * getBoundingClientRect, no setPointerCapture), so the ratio-preserving path is exercised through the
 * keyboard affordance with the image's rendered rect stubbed to real values.
 */

/** Insert an <img> into the editor via the URL-insert control and return the live element. */
function insertImage(container: HTMLElement): HTMLImageElement {
  fireEvent.click(screen.getByRole('button', { name: 'Insert image' }));
  fireEvent.change(screen.getByLabelText('Image URL'), {
    target: { value: 'https://cdn.example.com/pic.png' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Insert' }));
  return container.querySelector('[contenteditable] img') as HTMLImageElement;
}

/** Force a real rendered rect on an element (jsdom otherwise reports all-zero). */
function stubRect(el: Element, width: number, height: number): void {
  el.getBoundingClientRect = () =>
    ({ width, height, top: 0, left: 0, right: width, bottom: height, x: 0, y: 0 }) as DOMRect;
}

beforeEach(() => {
  vi.restoreAllMocks();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('RichTextEditor in-editor image resize', () => {
  it('reveals a "Resize image" handle when an inserted image is clicked', () => {
    const { container } = render(<RichTextEditor name="body" />);
    const img = insertImage(container);
    expect(screen.queryByRole('button', { name: 'Resize image' })).toBeNull();

    fireEvent.click(img);

    const handle = screen.getByRole('button', { name: 'Resize image' });
    expect(handle).toBeInTheDocument();
  });

  it('keeps the resize handle out of the toolbar roving-tabindex set', () => {
    const { container } = render(<RichTextEditor name="body" />);
    const img = insertImage(container);
    fireEvent.click(img);
    const handle = screen.getByRole('button', { name: 'Resize image' });
    // Toolbar buttons carry an explicit tabIndex for roving focus; the handle must not.
    expect(handle.getAttribute('tabindex')).toBeNull();
  });

  it('resizes preserving aspect ratio, writing integer width/height attributes (no px)', () => {
    const { container } = render(<RichTextEditor name="body" />);
    const img = insertImage(container);
    stubRect(img, 400, 300); // 4:3 rendered size
    // Give the editor a real content width so the maxW clamp does not collapse the result.
    const editor = container.querySelector('[contenteditable]') as HTMLElement;
    stubRect(editor, 800, 400);
    Object.defineProperty(editor, 'clientWidth', { value: 800, configurable: true });

    fireEvent.click(img);
    const handle = screen.getByRole('button', { name: 'Resize image' });
    // ArrowRight grows the width by ~10px, deriving height from the 4:3 ratio.
    fireEvent.keyDown(handle, { key: 'ArrowRight' });

    const width = Number(img.getAttribute('width'));
    const height = Number(img.getAttribute('height'));
    expect(width).toBe(410);
    expect(height).toBe(308); // round(410 * 300/400)
    expect(Number.isInteger(width)).toBe(true);
    expect(Number.isInteger(height)).toBe(true);
    // width/height must be bare integers (no "px") so the sanitiser preserves them.
    expect(img.getAttribute('width')).not.toContain('px');
    expect(img.style.maxWidth).toBe('100%');
  });

  it('produces markup that survives the email sanitiser with its sizing attributes intact', () => {
    const { container } = render(<RichTextEditor name="body" />);
    const img = insertImage(container);
    stubRect(img, 400, 300);
    const editor = container.querySelector('[contenteditable]') as HTMLElement;
    stubRect(editor, 800, 400);
    Object.defineProperty(editor, 'clientWidth', { value: 800, configurable: true });

    fireEvent.click(img);
    fireEvent.keyDown(screen.getByRole('button', { name: 'Resize image' }), { key: 'ArrowRight' });

    const hidden = container.querySelector('input[type="hidden"][name="body"]') as HTMLInputElement;
    const clean = sanitizeEmailHtml(hidden.value);
    expect(clean).toContain('width="410"');
    expect(clean).toContain('height="308"');
    expect(clean).toContain('max-width: 100%');
  });
});
