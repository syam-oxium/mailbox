import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { OrgDocPicker } from '@app/components/org-doc-picker';
import type { OrgDocSummary } from '@app/lib/identity';

const docs: OrgDocSummary[] = [
  { id: 'doc-1', filename: 'company-profile.pdf', size: 2048 },
  { id: 'doc-2', filename: 'letterhead.png', size: 4096 },
];

describe('OrgDocPicker (attach company document)', () => {
  it('renders nothing when there are no company documents', () => {
    const { container } = render(
      <OrgDocPicker documents={[]} selectedIds={[]} onSelectedChange={() => {}} />,
    );
    expect(container.firstChild).toBeNull();
  });

  it('exposes selected ids as a comma-joined hidden orgDocIds field', () => {
    const { container } = render(
      <OrgDocPicker
        documents={docs}
        selectedIds={['doc-1', 'doc-2']}
        onSelectedChange={() => {}}
      />,
    );
    const hidden = container.querySelector('input[name="orgDocIds"]') as HTMLInputElement;
    expect(hidden).not.toBeNull();
    expect(hidden.value).toBe('doc-1,doc-2');
  });

  it('adds a document id when picked from the popover list', () => {
    const onChange = vi.fn();
    render(<OrgDocPicker documents={docs} selectedIds={[]} onSelectedChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'Attach company document' }));
    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: /company-profile\.pdf/ }));
    expect(onChange).toHaveBeenCalledWith(['doc-1']);
  });

  it('removes an already-selected document id when toggled off', () => {
    const onChange = vi.fn();
    render(<OrgDocPicker documents={docs} selectedIds={['doc-1']} onSelectedChange={onChange} />);
    fireEvent.click(screen.getByLabelText(/Remove company-profile\.pdf/));
    expect(onChange).toHaveBeenCalledWith([]);
  });

  it('shows a chip per selected document', () => {
    render(<OrgDocPicker documents={docs} selectedIds={['doc-2']} onSelectedChange={() => {}} />);
    const chips = screen.getByRole('list', { name: 'Attached company documents' });
    expect(chips).toHaveTextContent('letterhead.png');
  });
});
