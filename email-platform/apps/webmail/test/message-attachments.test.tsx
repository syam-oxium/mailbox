import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { expectNoA11yViolations } from './axe';
import { MessageAttachments } from '@app/components/message-attachments';
import type { MessageAttachmentView } from '@app/lib/attachment-view';

const items: MessageAttachmentView[] = [
  {
    id: 'att_1',
    filename: 'header.png',
    contentType: 'image/png',
    size: 1024,
    kind: 'image',
    url: '/api/attachments/m1/att_1',
    downloadUrl: '/api/attachments/m1/att_1?download=1',
  },
  {
    id: 'att_2',
    filename: 'spec.pdf',
    contentType: 'application/pdf',
    size: 2048,
    kind: 'pdf',
    url: '/api/attachments/m1/att_2',
    downloadUrl: '/api/attachments/m1/att_2?download=1',
  },
  {
    id: 'att_3',
    filename: 'archive.zip',
    contentType: 'application/zip',
    size: 3072,
    kind: 'file',
    url: '/api/attachments/m1/att_3',
    downloadUrl: '/api/attachments/m1/att_3?download=1',
  },
];

describe('MessageAttachments (UI-THREAD-002)', () => {
  it('previews images, embeds PDFs, and cards other files with view + download', () => {
    const { container } = render(<MessageAttachments items={items} />);
    // Image → <img> with the filename as alt.
    const img = screen.getByAltText('header.png') as HTMLImageElement;
    expect(img.getAttribute('src')).toBe('/api/attachments/m1/att_1');
    expect(img).toHaveAttribute('loading', 'lazy');
    // PDF → <object>.
    expect(container.querySelector('object[type="application/pdf"]')).not.toBeNull();
    // File card.
    expect(screen.getByText('archive.zip')).toBeInTheDocument();
    // Every attachment exposes accessible View + Download controls naming the file.
    expect(screen.getAllByRole('link', { name: /View header\.png/ })).toHaveLength(1);
    expect(screen.getAllByRole('link', { name: /Download archive\.zip/ })).toHaveLength(1);
  });

  it('renders nothing when there are no attachments', () => {
    const { container } = render(<MessageAttachments items={[]} />);
    expect(container.firstChild).toBeNull();
  });

  it('has no accessibility violations', async () => {
    const { container } = render(<MessageAttachments items={items} />);
    await expectNoA11yViolations(container);
  });
});
