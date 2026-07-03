import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { LabelChips, LabelPicker } from '@app/components/label-chips';
import { expectNoA11yViolations } from './axe';

const options = [
  { id: 'work', name: 'Work' },
  { id: 'urgent', name: 'Urgent' },
  { id: 'finance', name: 'Finance' },
];

describe('LabelChips (UI-LABEL-001)', () => {
  it('names each label in text and offers a labelled remove control', async () => {
    const onRemove = vi.fn();
    const { container } = render(<LabelChips labels={options} onRemove={onRemove} />);
    expect(screen.getByText('Work')).toBeInTheDocument();
    const removeUrgent = screen.getByRole('button', { name: 'Remove label Urgent' });
    fireEvent.click(removeUrgent);
    expect(onRemove).toHaveBeenCalledWith('urgent');
    await expectNoA11yViolations(container);
  });
});

describe('LabelPicker (UI-LABEL-002)', () => {
  it('is a multi-selectable listbox that announces the selection count', async () => {
    const onChange = vi.fn();
    const { container } = render(<LabelPicker options={options} onChange={onChange} />);
    const listbox = screen.getByRole('listbox', { name: 'Apply labels' });
    expect(listbox).toHaveAttribute('aria-multiselectable', 'true');

    const work = screen.getByRole('option', { name: /Work/ });
    fireEvent.click(work);
    expect(work).toHaveAttribute('aria-selected', 'true');
    expect(onChange).toHaveBeenCalledWith(['work']);
    expect(screen.getByRole('status')).toHaveTextContent('1 label selected');

    const finance = screen.getByRole('option', { name: /Finance/ });
    fireEvent.keyDown(finance, { key: 'Enter' });
    expect(finance).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('status')).toHaveTextContent('2 labels selected');

    await expectNoA11yViolations(container);
  });
});
