import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { expectNoA11yViolations } from './axe';

// --- Server-action wiring (mocked platform + session + next/cache) -------------------------------

const createTask = vi.fn(async (_owner: string, _input: unknown) => ({ id: 'tsk-1' }));
const toggle = vi.fn(async (_id: string) => ({ id: 'tsk-1' }));
const del = vi.fn(async (_id: string) => {});
const revalidatePath = vi.fn();

vi.mock('next/cache', () => ({ revalidatePath: (p: string) => revalidatePath(p) }));
vi.mock('@app/lib/session', () => ({ getActor: () => ({ email: 'me@acme.com' }) }));
vi.mock('@app/lib/platform', () => ({
  platform: {
    owner: 'me@acme.com',
    tasks: {
      createTask: (owner: string, input: unknown) => createTask(owner, input),
      toggleTask: (id: string) => toggle(id),
      deleteTask: (id: string) => del(id),
    },
  },
}));

import { addTask, toggleTask, deleteTask } from '@app/app/mail/tasks/actions';

function form(entries: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(entries)) fd.append(k, v);
  return fd;
}

describe('tasks actions (SYS-TSK-001)', () => {
  beforeEach(() => {
    createTask.mockClear();
    toggle.mockClear();
    del.mockClear();
    revalidatePath.mockClear();
  });

  it('addTask creates a task for the signed-in owner and revalidates', async () => {
    const result = await addTask({ ok: false }, form({ title: 'Buy milk', dueDate: '2026-07-10' }));
    expect(result.ok).toBe(true);
    expect(createTask).toHaveBeenCalledWith('me@acme.com', {
      title: 'Buy milk',
      dueDate: '2026-07-10',
    });
    expect(revalidatePath).toHaveBeenCalledWith('/mail/tasks');
  });

  it('addTask rejects an empty title without hitting the service', async () => {
    const result = await addTask({ ok: false }, form({ title: '   ' }));
    expect(result.ok).toBe(false);
    expect(createTask).not.toHaveBeenCalled();
  });

  it('toggleTask and deleteTask call the service and revalidate', async () => {
    await toggleTask('tsk-1');
    expect(toggle).toHaveBeenCalledWith('tsk-1');
    await deleteTask('tsk-1');
    expect(del).toHaveBeenCalledWith('tsk-1');
    expect(revalidatePath).toHaveBeenCalledTimes(2);
  });
});

// --- View interactions (jsdom) -------------------------------------------------------------------

const refresh = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));

import { TasksView, type TaskItem } from '@app/app/mail/tasks/tasks-view';

const items: TaskItem[] = [
  { id: 'tsk-1', title: 'Write report', done: false, dueDate: '2026-07-10' },
  { id: 'tsk-2', title: 'Send invoice', done: true, dueDate: null },
];

describe('TasksView (SYS-TSK-001)', () => {
  beforeEach(() => {
    toggle.mockClear();
    del.mockClear();
    refresh.mockClear();
  });

  it('renders each task and strikes through completed ones', () => {
    render(<TasksView tasks={items} />);
    expect(screen.getByText('Write report')).toBeInTheDocument();
    expect(screen.getByText('Send invoice')).toHaveClass('line-through');
  });

  it('shows an empty state with no tasks', () => {
    render(<TasksView tasks={[]} />);
    expect(screen.getByText(/No tasks yet/)).toBeInTheDocument();
  });

  it('toggles a task and refreshes the view', async () => {
    render(<TasksView tasks={items} />);
    fireEvent.click(screen.getByRole('checkbox', { name: /Mark "Write report" done/ }));
    await waitFor(() => expect(toggle).toHaveBeenCalledWith('tsk-1'));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it('deletes a task and refreshes the view', async () => {
    render(<TasksView tasks={items} />);
    fireEvent.click(screen.getByRole('button', { name: /Delete "Send invoice"/ }));
    await waitFor(() => expect(del).toHaveBeenCalledWith('tsk-2'));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it('has no axe violations', async () => {
    const { container } = render(<TasksView tasks={items} />);
    await expectNoA11yViolations(container);
  });
});
