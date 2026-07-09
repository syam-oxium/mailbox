'use client';

import { useState } from 'react';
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
 * A generated password rendered as a delimited, copyable chip — NEVER inline in prose. The bordered
 * monospace box makes the exact value (including a trailing `!`, which our generator always ends in)
 * unambiguous; `select-all` selects the whole string on click, and the Copy button one-clicks it to the
 * clipboard. This closes the failure mode where an admin copied the password without its last character.
 */
function PasswordChip({ password }: { password: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(password);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard unavailable (insecure context / denied) — the select-all chip is the manual fallback.
    }
  };
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2">
      <code className="select-all rounded-md border border-border bg-background px-2 py-1 font-mono text-sm tracking-wide">
        {password}
      </code>
      <Button type="button" size="sm" variant="outline" onClick={copy}>
        {copied ? 'Copied ✓' : 'Copy'}
      </Button>
    </div>
  );
}

/**
 * Accessible status output for a form action. Errors use role="alert" (assertive); successes use a
 * polite live region (Doc-2 UI-A11Y-053 / UI-STATE). Status is conveyed by text + icon, never colour
 * alone (UI-A11Y-031). A generated credential (`result.password`) renders in a copyable chip, separate
 * from the prose, so it can never be mis-copied.
 */
export function FormStatus({ result }: { result: ActionResult }) {
  if (!result.message && !result.password) return null;
  if (result.ok) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="rounded-lg bg-success/10 px-3 py-2 text-sm text-foreground"
      >
        {result.message && (
          <p className="flex items-center gap-2">
            <span aria-hidden="true">✓</span>
            <span>{result.message}</span>
          </p>
        )}
        {result.password && <PasswordChip password={result.password} />}
      </div>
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
