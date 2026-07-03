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

/**
 * Accessible status output for a form action. Errors use role="alert" (assertive); successes use a
 * polite live region (Doc-2 UI-A11Y-053 / UI-STATE). Status is conveyed by text + icon, never colour
 * alone (UI-A11Y-031).
 */
export function FormStatus({ result }: { result: ActionResult }) {
  if (!result.message) return null;
  if (result.ok) {
    return (
      <p
        role="status"
        aria-live="polite"
        className="flex items-center gap-2 rounded-lg bg-success/10 px-3 py-2 text-sm text-foreground"
      >
        <span aria-hidden="true">✓</span>
        <span>{result.message}</span>
      </p>
    );
  }
  return (
    <p
      role="alert"
      className="flex items-center gap-2 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-foreground"
    >
      <span aria-hidden="true">⚠</span>
      <span>{result.message}</span>
    </p>
  );
}
