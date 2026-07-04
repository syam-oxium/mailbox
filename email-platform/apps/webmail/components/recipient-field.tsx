'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { Avatar, AvatarFallback, cn } from '@email-platform/ui';
import { X } from 'lucide-react';
import { suggestRecipients, type RecipientSuggestion } from '@app/lib/mail-actions';
import { Highlight } from '@app/components/highlight';
import { displayName, initials, avatarClass } from '@app/lib/ui-helpers';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function parseInitial(initial: string | undefined): string[] {
  return (initial ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * Tokenized recipient input (Doc-1 SYS-CON-003): recipients become removable chips; typing shows a
 * "Select a person" autocomplete over contacts + GAL + recent. The committed addresses are mirrored
 * into a hidden comma-joined input so the surrounding <form> submits them unchanged. Add via
 * select / Enter / comma; remove via ✕ or Backspace on an empty input.
 */
export function RecipientField({
  name,
  label,
  inputId,
  placeholder = 'Add recipient',
  initial,
  autoFocus,
}: {
  name: string;
  label: string;
  inputId: string;
  placeholder?: string;
  initial?: string;
  autoFocus?: boolean;
}) {
  const [chips, setChips] = useState<string[]>(() => parseInitial(initial));
  const [input, setInput] = useState('');
  const [results, setResults] = useState<RecipientSuggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();

  useEffect(() => {
    const q = input.trim();
    if (q.length === 0) {
      setResults([]);
      setOpen(false);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      suggestRecipients(q).then((r) => {
        if (cancelled) return;
        const filtered = r.filter((s) => !chips.includes(s.email));
        setResults(filtered);
        setOpen(filtered.length > 0);
        setActive(0);
      });
    }, 140);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [input, chips]);

  const addChip = (email: string) => {
    const e = email.trim().replace(/[,;]+$/, '');
    if (!e) return;
    setChips((c) => (c.includes(e) ? c : [...c, e]));
    setInput('');
    setResults([]);
    setOpen(false);
    setActive(0);
    inputRef.current?.focus();
  };

  const removeChip = (email: string) => setChips((c) => c.filter((x) => x !== email));

  // What the form actually submits: the committed chips PLUS a valid address still sitting in the
  // input. Deriving this at render time (rather than relying on onBlur's async commit) means an
  // address typed and immediately followed by clicking Send is never dropped — the blur-commit's
  // re-render can race the form serialization, which silently lost Cc/Bcc recipients.
  const pending = input.trim();
  const submittedEmails =
    EMAIL_RE.test(pending) && !chips.includes(pending) ? [...chips, pending] : chips;

  /** Commit the typed text as a chip if it looks like an email. Returns whether it committed. */
  const commitTyped = (): boolean => {
    const e = input.trim();
    if (EMAIL_RE.test(e)) {
      addChip(e);
      return true;
    }
    return false;
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (open && e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((a) => Math.min(results.length - 1, a + 1));
    } else if (open && e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(0, a - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (open && results[active]) addChip(results[active]!.email);
      else commitTyped();
    } else if (e.key === ',' || e.key === ';') {
      e.preventDefault();
      commitTyped();
    } else if (e.key === 'Escape' && open) {
      // Close only the suggestion list; don't let the composer's Escape handler discard the draft.
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
    } else if (e.key === 'Backspace' && input === '' && chips.length > 0) {
      setChips((c) => c.slice(0, -1));
    }
  };

  return (
    <div className="relative flex-1">
      <div className="flex flex-wrap items-center gap-1 py-2">
        {chips.map((email) => (
          <span
            key={email}
            title={email}
            className="inline-flex max-w-full items-center gap-1 rounded-md bg-secondary py-0.5 pl-2 pr-1 text-xs font-medium"
          >
            <span className="truncate">{displayName(email)}</span>
            <button
              type="button"
              aria-label={`Remove ${email}`}
              onClick={() => removeChip(email)}
              className="flex size-4 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-accent hover:text-foreground"
            >
              <X className="size-3" aria-hidden="true" />
            </button>
          </span>
        ))}
        <input
          id={inputId}
          ref={inputRef}
          type="text"
          role="combobox"
          aria-label={label}
          aria-expanded={open}
          aria-controls={open ? listId : undefined}
          aria-activedescendant={open && results[active] ? `${listId}-${active}` : undefined}
          autoComplete="off"
          autoFocus={autoFocus}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={onKeyDown}
          onBlur={() => {
            commitTyped();
            // Delay so a suggestion mousedown/click still registers.
            setTimeout(() => setOpen(false), 120);
          }}
          placeholder={chips.length === 0 ? placeholder : ''}
          className="h-6 min-w-[8rem] flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
        />
      </div>

      {/* Mirror to the form as a comma-joined value (parsed by the send action). */}
      <input type="hidden" name={name} value={submittedEmails.join(',')} />

      {open && results.length > 0 && (
        <ul
          id={listId}
          role="listbox"
          aria-label={`${label} suggestions`}
          className="absolute left-0 right-0 top-full z-20 mt-1 max-h-60 overflow-auto rounded-xl border border-border bg-card py-1 shadow-float scrollbar-soft"
        >
          <li
            role="presentation"
            className="px-3 pb-1 pt-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground"
          >
            Select a person
          </li>
          {results.map((s, i) => (
            <li
              key={s.email}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseEnter={() => setActive(i)}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => addChip(s.email)}
              className={cn(
                'mx-1 flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5',
                i === active ? 'bg-accent' : 'hover:bg-accent/60',
              )}
            >
              <Avatar className="size-6 shrink-0">
                <AvatarFallback className={cn('text-[10px] font-semibold', avatarClass(s.email))}>
                  {initials(s.name || s.email)}
                </AvatarFallback>
              </Avatar>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">
                  <Highlight text={s.name} query={input} />
                </span>
                <span className="block truncate text-xs text-muted-foreground">
                  <Highlight text={s.email} query={input} />
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
