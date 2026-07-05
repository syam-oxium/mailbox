import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { AttachmentList } from '@app/app/mail/chats/thread/attachment-list';
import type { AttachmentVM } from '@app/app/mail/chats/thread/types';

function vm(over: Partial<AttachmentVM> & Pick<AttachmentVM, 'id' | 'kind'>): AttachmentVM {
  return {
    filename: 'f',
    contentType: 'application/octet-stream',
    size: 100,
    url: `/api/chats/attachments/m1/${over.id}`,
    downloadUrl: `/api/chats/attachments/m1/${over.id}?download=1`,
    ...over,
  } as AttachmentVM;
}

describe('AttachmentList render switching (§ chat-attachments Feature C)', () => {
  it('renders an image as a thumbnail linking to the serve URL', () => {
    render(
      <AttachmentList
        attachments={[
          vm({ id: 'att_i', kind: 'image', contentType: 'image/png', filename: 'p.png' }),
        ]}
      />,
    );
    const img = screen.getByAltText('p.png') as HTMLImageElement;
    expect(img.getAttribute('src')).toBe('/api/chats/attachments/m1/att_i');
  });

  it('renders a generic file as a download card', () => {
    render(
      <AttachmentList
        attachments={[
          vm({ id: 'att_f', kind: 'file', contentType: 'application/pdf', filename: 'doc.pdf' }),
        ]}
      />,
    );
    const link = screen.getByRole('link') as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe('/api/chats/attachments/m1/att_f?download=1');
    expect(screen.getByText('doc.pdf')).toBeTruthy();
  });

  it('renders a voice note with a play control (no filename caption)', () => {
    render(
      <AttachmentList
        attachments={[
          vm({
            id: 'att_v',
            kind: 'voice',
            contentType: 'audio/webm',
            durationMs: 3000,
            waveform: [0.2, 0.8],
          }),
        ]}
      />,
    );
    expect(screen.getByLabelText('Play')).toBeTruthy();
    expect(screen.getByText('0:03')).toBeTruthy();
  });

  it('renders nothing for an empty list', () => {
    const { container } = render(<AttachmentList attachments={[]} />);
    expect(container.firstChild).toBeNull();
  });
});
