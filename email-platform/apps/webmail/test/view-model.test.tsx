import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import {
  filterTriage,
  viewStateToParams,
  paramsToViewState,
  parseSearchQuery,
  createFolderModel,
  addLabel,
  renameLabel,
  removeLabel,
  type Conversation,
} from '@app/lib/view-model';
import { TriageNav, AdvancedSearchForm } from '@app/app/mail/shared/triage-views';
import { FolderManager } from '@app/app/mail/settings/folder-manager';
import { expectNoA11yViolations } from './axe';

const convos: Conversation[] = [
  { id: '1', subject: 'A', assignee: 'me', status: 'open', labels: [], unread: true },
  { id: '2', subject: 'B', assignee: null, status: 'open', labels: [], unread: false },
  { id: '3', subject: 'C', assignee: 'you', status: 'closed', labels: [], unread: false },
];

describe('triage + view-state (UI-IA-001/004, UI-LABEL-003)', () => {
  it('filters canonical views by ownership/status', () => {
    expect(filterTriage(convos, 'mine', 'me').map((c) => c.id)).toEqual(['1']);
    expect(filterTriage(convos, 'unassigned', 'me').map((c) => c.id)).toEqual(['2']);
    expect(filterTriage(convos, 'all', 'me').map((c) => c.id)).toEqual(['1', '2']);
    expect(filterTriage(convos, 'closed', 'me').map((c) => c.id)).toEqual(['3']);
  });

  it('round-trips deep-linkable view state', () => {
    const params = viewStateToParams({ view: 'unassigned', sort: 'oldest', label: 'vip', q: 'hi' });
    const restored = paramsToViewState(params.toString());
    expect(restored).toEqual({ view: 'unassigned', sort: 'oldest', label: 'vip', q: 'hi' });
  });
});

describe('parseSearchQuery (UI-SEARCH-003)', () => {
  it('extracts operators and free text', () => {
    const c = parseSearchQuery('from:ada subject:invoice is:unread has:attachment overdue payment');
    expect(c.from).toBe('ada');
    expect(c.subject).toBe('invoice');
    expect(c.is).toContain('unread');
    expect(c.has).toContain('attachment');
    expect(c.text).toBe('overdue payment');
  });
});

describe('folder/label model (UI-LABEL-004/005)', () => {
  it('adds, renames, removes user labels and protects system names', () => {
    let m = createFolderModel();
    m = addLabel(m, 'VIP');
    expect(m.userLabels).toContain('VIP');
    m = renameLabel(m, 'VIP', 'Important');
    expect(m.userLabels).toEqual(['Important']);
    m = removeLabel(m, 'Important');
    expect(m.userLabels).toEqual([]);
    expect(() => addLabel(m, 'Inbox')).toThrow(/reserved/);
  });
});

describe('IA components', () => {
  it('TriageNav marks the active view and is deep-linked', async () => {
    const { container } = render(<TriageNav current="mine" />);
    const active = screen.getByRole('link', { name: 'Mine' });
    expect(active).toHaveAttribute('aria-current', 'page');
    expect(active).toHaveAttribute('href', '/mail/shared?view=mine');
    await expectNoA11yViolations(container);
  });

  it('AdvancedSearchForm builds an operator query from labelled fields', () => {
    const onSearch = vi.fn();
    render(<AdvancedSearchForm onSearch={onSearch} />);
    fireEvent.change(screen.getByLabelText('From'), { target: { value: 'ada' } });
    fireEvent.click(screen.getByLabelText('Unread only'));
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    expect(onSearch).toHaveBeenCalledWith('from:ada is:unread');
  });

  it('FolderManager creates a label and rejects reserved names', async () => {
    const { container } = render(<FolderManager />);
    fireEvent.change(screen.getByLabelText('New label'), { target: { value: 'Inbox' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(screen.getByRole('alert')).toHaveTextContent('reserved');
    fireEvent.change(screen.getByLabelText('New label'), { target: { value: 'Projects' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(screen.getByText('Projects')).toBeInTheDocument();
    await expectNoA11yViolations(container);
  });
});
