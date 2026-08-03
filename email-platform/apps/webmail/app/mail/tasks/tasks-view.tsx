'use client';

import { useRef, useTransition } from 'react';
import { useFormState } from 'react-dom';
import { useRouter } from 'next/navigation';
import { Button, Checkbox, Input, cn } from '@email-platform/ui';
import { Trash2, ListTodo } from 'lucide-react';
import { EMPTY_RESULT } from '@app/lib/action-types';
import { SubmitButton, FormStatus } from '@app/components/form';
import { addTask, toggleTask, deleteTask } from './actions';
import { shortDate } from './work-lib';

export interface TaskItem {
  id: string;
  title: string;
  done: boolean;
  dueDate?: string | null;
}

// Deterministic (no toLocaleDateString): this renders on the server, and a locale-dependent
// day/month order hydration-mismatches against the browser locale.
function formatDue(dueDate: string): string {
  return shortDate(dueDate.length <= 10 ? dueDate : dueDate.slice(0, 10)) ?? dueDate;
}

export function TasksView({ tasks }: { tasks: TaskItem[] }) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [state, formAction] = useFormState(async (prev: typeof EMPTY_RESULT, data: FormData) => {
    const result = await addTask(prev, data);
    if (result.ok) formRef.current?.reset();
    return result;
  }, EMPTY_RESULT);

  return (
    <div className="space-y-6">
      <form ref={formRef} action={formAction} className="space-y-3" noValidate>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Input
            name="title"
            aria-label="Task"
            placeholder="Add a task…"
            autoComplete="off"
            className="flex-1"
          />
          <Input type="date" name="dueDate" aria-label="Due date" className="sm:w-44" />
          <SubmitButton className="shrink-0">Add task</SubmitButton>
        </div>
        <FormStatus result={state} />
      </form>

      {tasks.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-border bg-card/50 p-12 text-center">
          <ListTodo className="size-8 text-muted-foreground" aria-hidden="true" />
          <p className="text-sm text-muted-foreground">No tasks yet. Add your first one above.</p>
        </div>
      ) : (
        <ul className="space-y-2">
          {tasks.map((task) => (
            <TaskRow key={task.id} task={task} onChanged={() => router.refresh()} />
          ))}
        </ul>
      )}
    </div>
  );
}

function TaskRow({ task, onChanged }: { task: TaskItem; onChanged: () => void }) {
  const [pending, startTransition] = useTransition();

  const onToggle = () =>
    startTransition(async () => {
      await toggleTask(task.id);
      onChanged();
    });

  const onDelete = () =>
    startTransition(async () => {
      await deleteTask(task.id);
      onChanged();
    });

  return (
    <li
      className={cn(
        'flex items-center gap-3 rounded-2xl border border-border bg-card p-3 shadow-soft transition-shadow hover:shadow-card',
        pending && 'opacity-60',
      )}
    >
      <Checkbox
        checked={task.done}
        onCheckedChange={onToggle}
        disabled={pending}
        aria-label={task.done ? `Mark "${task.title}" not done` : `Mark "${task.title}" done`}
      />
      <div className="min-w-0 flex-1">
        <p
          className={cn('truncate font-medium', task.done && 'text-muted-foreground line-through')}
        >
          {task.title}
        </p>
        {task.dueDate && (
          <p className="text-xs text-muted-foreground">Due {formatDue(task.dueDate)}</p>
        )}
      </div>
      <Button
        variant="ghost"
        size="icon-sm"
        onClick={onDelete}
        disabled={pending}
        aria-label={`Delete "${task.title}"`}
        className="text-muted-foreground hover:text-destructive"
      >
        <Trash2 className="size-4" aria-hidden="true" />
      </Button>
    </li>
  );
}
