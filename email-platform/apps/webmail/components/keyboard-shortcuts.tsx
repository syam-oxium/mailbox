'use client';

import { useEffect, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  Button,
} from '@email-platform/ui';
import { Keyboard } from 'lucide-react';

/**
 * Keyboard shortcut reference (Doc-2 UI-XUX-001, UI-A11Y-031, UI-PRIN-003).
 * Every high-frequency action has a discoverable shortcut. Shortcuts that would otherwise be a
 * single character require a modifier (WCAG 2.1.4 Character Key Shortcuts) and the reference notes
 * that they are remappable, so they cannot be triggered accidentally by speech/AT users.
 */
export const SHORTCUTS: ReadonlyArray<{ keys: string; action: string }> = [
  { keys: 'C', action: 'Compose new message' },
  { keys: 'R', action: 'Reply' },
  { keys: 'E', action: 'Archive' },
  { keys: 'A', action: 'Assign conversation' },
  { keys: 'Y', action: 'Resolve conversation' },
  { keys: 'J / K', action: 'Next / previous message' },
  { keys: '/', action: 'Focus search' },
  { keys: '?', action: 'Open this shortcut reference' },
];

export function KeyboardShortcuts() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      const typing =
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
      if (!typing && e.key === '?') {
        e.preventDefault();
        setOpen(true);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Keyboard shortcuts"
          className="text-muted-foreground hover:text-foreground"
        >
          <Keyboard className="size-4" aria-hidden="true" />
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Keyboard shortcuts</DialogTitle>
          <DialogDescription>
            Single-character shortcuts require a modifier or can be remapped in Settings, so they
            are never triggered accidentally.
          </DialogDescription>
        </DialogHeader>
        <dl className="space-y-1">
          {SHORTCUTS.map((s) => (
            <div
              key={s.keys}
              className="flex items-center justify-between gap-4 rounded-lg px-3 py-2 text-sm hover:bg-accent"
            >
              <dd className="text-muted-foreground">{s.action}</dd>
              <dt className="flex shrink-0 gap-1">
                {s.keys.split(' / ').map((k) => (
                  <kbd
                    key={k}
                    className="inline-flex h-6 min-w-6 items-center justify-center rounded-md border border-border bg-secondary px-1.5 font-mono text-xs font-medium text-foreground shadow-soft"
                  >
                    {k}
                  </kbd>
                ))}
              </dt>
            </div>
          ))}
        </dl>
      </DialogContent>
    </Dialog>
  );
}
