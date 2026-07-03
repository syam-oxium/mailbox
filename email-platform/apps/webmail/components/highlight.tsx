import { Fragment } from 'react';
import { cn } from '@email-platform/ui';

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Render `text` with case-insensitive matches of the (space-separated) query terms wrapped in a
 * highlight. Used by the search palette and results list so the matched term stands out (Notion).
 */
export function Highlight({
  text,
  query,
  className = 'bg-transparent font-medium text-primary',
}: {
  text: string;
  query: string;
  className?: string;
}) {
  const terms = query.trim().split(/\s+/).filter(Boolean);
  if (terms.length === 0) return <>{text}</>;
  const re = new RegExp(`(${terms.map(escapeRegExp).join('|')})`, 'ig');
  const parts = text.split(re);
  return (
    <>
      {parts.map((part, i) =>
        i % 2 === 1 ? (
          <mark key={i} className={cn('rounded-[3px] px-0.5', className)}>
            {part}
          </mark>
        ) : (
          <Fragment key={i}>{part}</Fragment>
        ),
      )}
    </>
  );
}
