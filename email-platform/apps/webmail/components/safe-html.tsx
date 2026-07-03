import { sanitizeEmailHtml } from '@email-platform/ui';

/**
 * Renders untrusted email HTML safely (Doc-2 UI-THREAD-002, UI-RISK-07).
 * Content is sanitised (no scripts, embeds, handlers, or dangerous URLs) and rendered inline so the
 * screen-reader reading order is preserved (an opaque iframe would break AT reading order).
 */
export function SafeHtml({ html, className }: { html: string; className?: string }) {
  const clean = sanitizeEmailHtml(html);
  return (
    <div
      className={className}
      // Sanitised above; inline render keeps reading order for assistive tech.
      dangerouslySetInnerHTML={{ __html: clean }}
    />
  );
}
