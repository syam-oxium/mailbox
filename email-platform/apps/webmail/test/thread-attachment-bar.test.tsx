import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { expectNoA11yViolations } from './axe';
import { ThreadAttachmentBar } from '@app/components/thread-attachment-bar';
import type { MessageAttachmentView } from '@app/lib/attachment-view';

const items: MessageAttachmentView[] = [
  {
    id: 'att_1',
    filename: 'photo.png',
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
];

describe('ThreadAttachmentBar (UI-THREAD-002)', () => {
  it('renders one chip per attachment with View + Download links, no inline preview', () => {
    const { container } = render(<ThreadAttachmentBar items={items} />);

    // No big <img>/<object> previews — this is an icon-only docked tray.
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('object')).toBeNull();

    // Each attachment exposes a View (new tab) and Download link naming the file + type + size.
    const view1 = screen.getByLabelText(/View photo\.png \(image\/png/i);
    expect(view1).toHaveAttribute('href', '/api/attachments/m1/att_1');
    expect(view1).toHaveAttribute('target', '_blank');
    const dl2 = screen.getByLabelText(/Download spec\.pdf \(application\/pdf/i);
    expect(dl2).toHaveAttribute('href', '/api/attachments/m1/att_2?download=1');
    expect(dl2).toHaveAttribute('download', 'spec.pdf');
  });

  it('renders nothing when there are no attachments', () => {
    const { container } = render(<ThreadAttachmentBar items={[]} />);
    expect(container.firstChild).toBeNull();
  });

  it('has no accessibility violations', async () => {
    const { container } = render(<ThreadAttachmentBar items={items} />);
    await expectNoA11yViolations(container);
  });
});
