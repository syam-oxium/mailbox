'use server';

import { revalidatePath } from 'next/cache';
import { platform } from '@app/lib/platform';
import { getActor } from '@app/lib/session';
import type { ActionResult } from '@app/lib/action-types';

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong.';
}

/** Add a task from the compose row (title required, due date optional). */
export async function addTask(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  if (!getActor()) return { ok: false, message: 'Please sign in.' };
  const title = String(formData.get('title') ?? '').trim();
  const dueDate = String(formData.get('dueDate') ?? '').trim() || null;
  if (!title) return { ok: false, message: 'Enter a task.' };
  try {
    await platform.tasks.createTask(platform.owner, { title, dueDate });
    revalidatePath('/mail/tasks');
    return { ok: true, message: 'Task added.' };
  } catch (error: unknown) {
    return { ok: false, message: getErrorMessage(error) };
  }
}

/** Flip a task's completion state. */
export async function toggleTask(id: string): Promise<void> {
  if (!getActor()) throw new Error('Please sign in.');
  await platform.tasks.toggleTask(id);
  revalidatePath('/mail/tasks');
}

/** Remove a task. */
export async function deleteTask(id: string): Promise<void> {
  if (!getActor()) throw new Error('Please sign in.');
  await platform.tasks.deleteTask(id);
  revalidatePath('/mail/tasks');
}
