import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import type { AttachmentMeta } from '@email-platform/mailbox';
import { sanitizeEmailHtml, RichTextEditor } from '@email-platform/ui';
import { rewriteCidReferences, visibleAttachmentViews } from '@app/lib/attachment-view';
import { SafeHtml } from '@app/components/safe-html';

/**
 * Inline images (body + signature): received cid: references resolve to attachment-serving URLs,
 * allowed inline images survive sanitisation and render, and the composer can insert an image by URL.
 */

const att = (over: Partial<AttachmentMeta>): AttachmentMeta => ({
  id: 'att_1',
  blobId: 'blob_1',
  filename: 'logo.png',
  contentType: 'image/png',
  size: 10,
  inline: true,
  sha256: 'deadbeef',
  ...over,
});

describe('rewriteCidReferences (inline cid → serving URL)', () => {
  it('rewrites a matching cid: img src to the attachment-serving URL', () => {
    const body = '<p>Hi</p><img src="cid:logo@mail" alt="logo">';
    const out = rewriteCidReferences(body, 'msg_9', [att({ id: 'att_7', contentId: 'logo@mail' })]);
    expect(out).toContain('src="/api/attachments/msg_9/att_7"');
    expect(out).not.toContain('cid:');
  });

  it('matches content-ids regardless of angle brackets / case', () => {
    const body = '<img src="cid:ABC" alt="x">';
    const out = rewriteCidReferences(body, 'm', [att({ id: 'att_2', contentId: '<abc>' })]);
    expect(out).toContain('src="/api/attachments/m/att_2"');
  });

  it('leaves an unmatched cid: reference untouched (resilient)', () => {
    const body = '<img src="cid:missing" alt="x">';
    const out = rewriteCidReferences(body, 'm', [att({ id: 'att_2', contentId: 'other' })]);
    expect(out).toContain('cid:missing');
  });

  it('is a no-op when attachments carry no contentId (current pipeline)', () => {
    const body = '<img src="cid:logo" alt="x">';
    const out = rewriteCidReferences(body, 'm', [att({ contentId: undefined })]);
    expect(out).toBe(body);
  });

  it('leaves https/data:image inline images alone', () => {
    const body = '<img src="https://x/y.png" alt="a"><img src="data:image/png;base64,AA" alt="b">';
    const out = rewriteCidReferences(body, 'm', [att({ contentId: 'logo' })]);
    expect(out).toBe(body);
  });
});

describe('visibleAttachmentViews (inline images are NOT listed as attachments)', () => {
  it('excludes an inline image whose contentId the body references via cid:', () => {
    const body = '<p>Hi</p><img src="cid:logo@sig" alt="logo">';
    const views = visibleAttachmentViews('m1', body, [
      att({ id: 'att_logo', contentId: 'logo@sig' }),
    ]);
    expect(views).toHaveLength(0);
  });

  it('keeps a real attachment that the body does not reference', () => {
    const body = '<p>See attached</p>';
    const views = visibleAttachmentViews('m1', body, [
      att({ id: 'att_doc', filename: 'report.pdf', contentType: 'application/pdf' }),
    ]);
    expect(views).toHaveLength(1);
    expect(views[0]!.filename).toBe('report.pdf');
  });

  it('lists an inline-flagged image that is NOT referenced (so it stays reachable)', () => {
    const body = '<p>no images here</p>';
    const views = visibleAttachmentViews('m1', body, [
      att({ id: 'att_x', inline: true, contentId: 'orphan@x' }),
    ]);
    expect(views).toHaveLength(1);
  });

  it('drops ids named in excludeIds (e.g. calendar .ics shown as an invite card)', () => {
    const body = '<p>invite</p>';
    const views = visibleAttachmentViews(
      'm1',
      body,
      [att({ id: 'att_ics', filename: 'invite.ics', contentType: 'text/calendar' })],
      new Set(['att_ics']),
    );
    expect(views).toHaveLength(0);
  });
});

describe('SafeHtml renders allowed inline images', () => {
  it('keeps an https image and a rewritten attachment URL', () => {
    const rewritten = rewriteCidReferences('<p>body</p><img src="cid:sig@x" alt="sig">', 'm1', [
      att({ id: 'att_3', contentId: 'sig@x' }),
    ]);
    const { container } = render(<SafeHtml html={rewritten} />);
    const img = container.querySelector('img');
    expect(img).not.toBeNull();
    expect(img?.getAttribute('src')).toBe('/api/attachments/m1/att_3');
  });

  it('drops an image with an onerror handler', () => {
    const { container } = render(
      <SafeHtml html={sanitizeEmailHtml('<img src=x onerror=alert(1)>')} />,
    );
    const img = container.querySelector('img');
    expect(img?.getAttribute('onerror')).toBeNull();
  });
});

describe('RichTextEditor image-insert control', () => {
  it('exposes an accessible Insert image button that opens a URL field', () => {
    render(<RichTextEditor name="body" />);
    const btn = screen.getByRole('button', { name: 'Insert image' });
    expect(btn).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(btn);
    expect(btn).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByLabelText('Image URL')).toBeInTheDocument();
    expect(screen.getByLabelText('Image description (alt text)')).toBeInTheDocument();
  });

  it('inserts an https <img> into the editor and mirrors it into the hidden input', () => {
    const { container } = render(<RichTextEditor name="body" />);
    fireEvent.click(screen.getByRole('button', { name: 'Insert image' }));
    fireEvent.change(screen.getByLabelText('Image URL'), {
      target: { value: 'https://cdn.example.com/pic.png' },
    });
    fireEvent.change(screen.getByLabelText('Image description (alt text)'), {
      target: { value: 'Pic' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Insert' }));
    const img = container.querySelector('[contenteditable] img');
    expect(img?.getAttribute('src')).toBe('https://cdn.example.com/pic.png');
    expect(img?.getAttribute('alt')).toBe('Pic');
    const hidden = container.querySelector('input[type="hidden"][name="body"]') as HTMLInputElement;
    expect(hidden.value).toContain('<img');
    expect(hidden.value).toContain('https://cdn.example.com/pic.png');
  });

  it('normalises a bare host to https', () => {
    const { container } = render(<RichTextEditor name="body" />);
    fireEvent.click(screen.getByRole('button', { name: 'Insert image' }));
    fireEvent.change(screen.getByLabelText('Image URL'), {
      target: { value: 'cdn.example.com/a.png' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Insert' }));
    const img = container.querySelector('[contenteditable] img');
    expect(img?.getAttribute('src')).toBe('https://cdn.example.com/a.png');
  });
});
