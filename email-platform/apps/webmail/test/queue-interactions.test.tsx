import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { VirtualList, computeWindow } from '@app/components/virtual-list';
import { SelectableList } from '@app/components/bulk-select';
import { ToastProvider, useToast } from '@app/components/toast';
import { expectNoA11yViolations } from './axe';

describe('computeWindow (UI-PERF-001 / UI-QUEUE-005)', () => {
  it('renders only a small window of a large list', () => {
    const w = computeWindow(10000, 40, 400, 0);
    expect(w.startIndex).toBe(0);
    expect(w.endIndex).toBeLessThan(50);
    expect(w.totalHeight).toBe(400000);
  });
  it('offsets correctly when scrolled', () => {
    const w = computeWindow(10000, 40, 400, 4000);
    expect(w.startIndex).toBeGreaterThan(90);
    expect(w.offsetY).toBe(w.startIndex * 40);
  });
});

describe('VirtualList (UI-PERF-001)', () => {
  const items = Array.from({ length: 5000 }, (_, i) => ({ id: String(i), text: `Row ${i}` }));
  it('mounts only a fraction of 5000 rows into the DOM', () => {
    render(
      <VirtualList
        items={items}
        itemHeight={40}
        height={400}
        ariaLabel="Messages"
        getKey={(i) => i.id}
        renderItem={(i) => <span>{i.text}</span>}
      />,
    );
    const rendered = screen.getAllByRole('listitem');
    expect(rendered.length).toBeLessThan(40);
    expect(screen.getByRole('list', { name: 'Messages' })).toHaveAttribute('aria-rowcount', '5000');
  });
});

describe('SelectableList (UI-QUEUE-004)', () => {
  const items = [
    { id: 'a', label: 'Invoice' },
    { id: 'b', label: 'Standup' },
  ];
  it('selects all and announces the count, runs a bulk action', () => {
    const onRun = vi.fn();
    render(<SelectableList items={items} actions={[{ id: 'archive', label: 'Archive', onRun }]} />);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select all conversations' }));
    expect(screen.getByRole('status')).toHaveTextContent('2 selected');
    fireEvent.click(screen.getByRole('button', { name: 'Archive' }));
    expect(onRun).toHaveBeenCalledWith(['a', 'b']);
  });

  it('confirms destructive bulk actions before running (UI-A11Y-055)', () => {
    const onRun = vi.fn();
    render(
      <SelectableList
        items={items}
        actions={[{ id: 'del', label: 'Delete', onRun, confirm: true }]}
      />,
    );
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select Invoice' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(onRun).not.toHaveBeenCalled();
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    expect(onRun).toHaveBeenCalledWith(['a']);
  });
});

function UndoHarness() {
  const { notify } = useToast();
  const undo = vi.fn();
  return (
    <button
      onClick={() => notify({ message: 'Archived', tone: 'success', onUndo: undo, durationMs: 0 })}
    >
      go
    </button>
  );
}

describe('Toast + Undo (UI-QUEUE-006 / UI-XUX-003)', () => {
  it('shows a confirmation with Undo, announced politely', async () => {
    const { container } = render(
      <ToastProvider>
        <UndoHarness />
      </ToastProvider>,
    );
    await act(async () => {
      fireEvent.click(screen.getByText('go'));
    });
    expect(screen.getByRole('status')).toHaveTextContent('Archived');
    expect(screen.getByRole('button', { name: 'Undo' })).toBeInTheDocument();
    await expectNoA11yViolations(container);
  });
});
