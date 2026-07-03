'use client';

import { useFormStatus } from 'react-dom';
import { Button, type ButtonProps } from '@email-platform/ui';
import type { ActionResult } from '@app/lib/action-types';

export function SubmitButton({ children, ...props }: ButtonProps) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" disabled={pending} aria-busy={pending} {...props}>
      {pending ? 'Working…' : children}
    </Button>
  );
}

export function FormStatus({ result }: { result: ActionResult }) {
  if (!result.message) return null;
  return (
    <p
      role={result.ok ? 'status' : 'alert'}
      aria-live={result.ok ? 'polite' : undefined}
      className="flex items-center gap-2 rounded-lg bg-muted px-3 py-2 text-sm text-foreground"
    >
      <span aria-hidden="true">{result.ok ? '✓' : '⚠'}</span>
      <span>{result.message}</span>
    </p>
  );
}
