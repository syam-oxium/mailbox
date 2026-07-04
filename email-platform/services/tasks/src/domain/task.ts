/**
 * SYS-TSK-001 — Personal to-do item. One task belongs to a single owner (per-user list).
 */

export interface Task {
  id: string;
  ownerId: string;
  title: string;
  notes?: string;
  done: boolean;
  /** ISO date (YYYY-MM-DD) or a full ISO timestamp; null/undefined means no due date. */
  dueDate?: string | null;
  createdAt: string;
}

/** Immutable — returns a copy with `done` flipped. */
export function toggleDone(task: Task): Task {
  return { ...task, done: !task.done };
}

/** Immutable — returns a copy with `done` set explicitly. */
export function setDone(task: Task, done: boolean): Task {
  return { ...task, done };
}
