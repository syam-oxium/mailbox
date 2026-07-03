import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { expectNoA11yViolations } from './axe';
import { AttachmentChips, attachmentsOverLimit } from '@app/components/attachment-chips';

function file(name: string, size: number, type = 'application/pdf'): File {
  return new File([new Uint8Array(size)], name, { type });
}

describe('AttachmentChips (UI-COMP attachments)', () => {
  it('renders a chip with the file name and size', () => {
    render(<AttachmentChips files={[file('spec.pdf', 2048)]} onFilesChange={() => {}} />);
    expect(screen.getByText('spec.pdf')).toBeInTheDocument();
    expect(screen.getByText('2 KB')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Attach files' })).toBeInTheDocument();
  });

  it('removes a file from the kept set', () => {
    const onChange = vi.fn();
    render(
      <AttachmentChips files={[file('a.pdf', 10), file('b.pdf', 10)]} onFilesChange={onChange} />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Remove a\.pdf/ }));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0][0]).toEqual([expect.objectContaining({ name: 'b.pdf' })]);
  });

  it('flags an over-limit total and computes the guard', () => {
    render(
      <AttachmentChips files={[file('big.bin', 26 * 1024 * 1024)]} onFilesChange={() => {}} />,
    );
    expect(screen.getByRole('alert')).toHaveTextContent(/25 MB/);
    expect(attachmentsOverLimit([file('big.bin', 26 * 1024 * 1024)])).toBe(true);
    expect(attachmentsOverLimit([file('ok.bin', 1024)])).toBe(false);
  });

  it('has no accessibility violations', async () => {
    const { container } = render(
      <AttachmentChips files={[file('spec.pdf', 2048)]} onFilesChange={() => {}} />,
    );
    await expectNoA11yViolations(container);
  });
});
