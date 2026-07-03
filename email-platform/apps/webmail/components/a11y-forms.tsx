'use client';

import { useEffect, useId, useRef, type ReactNode } from 'react';

interface FieldRenderProps {
  id: string;
  describedBy: string | undefined;
  invalid: boolean;
}

/**
 * Field wrapper (Doc-2 UI-A11Y-090/091): persistent label, constraints/required text, and errors
 * associated via aria-describedby with aria-invalid — announced, never placeholder-only.
 */
export function Field({
  label,
  hint,
  error,
  required,
  children,
}: {
  label: string;
  hint?: string;
  error?: string;
  required?: boolean;
  children: (props: FieldRenderProps) => ReactNode;
}) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const errId = error ? `${id}-err` : undefined;
  const describedBy = [hintId, errId].filter(Boolean).join(' ') || undefined;

  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-sm font-medium">
        {label}
        {required ? (
          <span className="text-destructive">
            {' '}
            *<span className="sr-only"> required</span>
          </span>
        ) : null}
      </label>
      {hint ? (
        <p id={hintId} className="text-xs text-muted-foreground">
          {hint}
        </p>
      ) : null}
      {children({ id, describedBy, invalid: Boolean(error) })}
      {error ? (
        <p id={errId} role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Focus management on view/route change (Doc-2 UI-A11Y-071): when `routeKey` changes, focus moves
 * to the region heading so focus is never lost to <body>.
 */
export function useFocusOnChange<T extends HTMLElement>(routeKey: string) {
  const ref = useRef<T>(null);
  useEffect(() => {
    ref.current?.focus();
  }, [routeKey]);
  return ref;
}

export function RouteHeading({ routeKey, children }: { routeKey: string; children: ReactNode }) {
  const ref = useFocusOnChange<HTMLHeadingElement>(routeKey);
  return (
    <h1 ref={ref} tabIndex={-1} className="text-xl font-semibold outline-none">
      {children}
    </h1>
  );
}
