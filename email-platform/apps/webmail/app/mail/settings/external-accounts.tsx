'use client';

import { useState, useTransition } from 'react';
import { useFormState } from 'react-dom';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Input, Label, cn } from '@email-platform/ui';
import { AlertCircle, Inbox, X } from 'lucide-react';
import { addExternalAccount, removeExternalAccount } from '@app/lib/external-mail-actions';
import { EMPTY_RESULT } from '@app/lib/action-types';
import { SubmitButton, FormStatus } from '@app/components/form';
import type { ExternalAccountVM, ExternalProviderOptionVM } from '@app/lib/external-mail-types';

/** Colour token → dot background. Matches the set cycled by the service (ACCOUNT_COLORS). */
const COLOR_DOT: Record<string, string> = {
  primary: 'bg-primary',
  highlight: 'bg-highlight',
  success: 'bg-success',
  warning: 'bg-warning',
  destructive: 'bg-destructive',
};

/**
 * Settings card body for external email accounts (SYS-EXT-001): the list of linked addresses with
 * open/remove controls, and the add form (provider presets + manual IMAP/SMTP for `custom`).
 * Credentials are verified server-side before anything is stored, so errors surface right here.
 */
export function ExternalAccountsManager({
  accounts,
  providers,
}: {
  accounts: ExternalAccountVM[];
  providers: ExternalProviderOptionVM[];
}) {
  const router = useRouter();
  const [state, formAction] = useFormState(addExternalAccount, EMPTY_RESULT);
  const [provider, setProvider] = useState(providers[0]?.provider ?? 'gmail');
  const [pending, startTransition] = useTransition();

  const selected = providers.find((p) => p.provider === provider);

  const remove = (id: string) => {
    startTransition(async () => {
      await removeExternalAccount(id);
      router.refresh();
    });
  };

  return (
    <div className="space-y-6">
      {accounts.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No other accounts yet. Connect Gmail, Outlook, Yahoo, iCloud, or any IMAP mailbox to read
          and send its mail from here.
        </p>
      ) : (
        <ul className="space-y-2">
          {accounts.map((a) => (
            <li
              key={a.id}
              className="flex items-center gap-3 rounded-lg bg-secondary/50 px-3 py-2.5 text-sm"
            >
              <span
                className={cn('size-2.5 shrink-0 rounded-full', COLOR_DOT[a.color] ?? 'bg-primary')}
                aria-hidden="true"
              />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate font-medium">{a.displayName}</span>
                <span className="truncate text-xs text-muted-foreground">
                  {a.accountEmail} · {a.providerLabel}
                </span>
              </span>
              {a.status === 'error' && (
                <span className="flex items-center gap-1 text-xs text-destructive">
                  <AlertCircle className="size-3.5 shrink-0" aria-hidden="true" />
                  <span className="max-w-48 truncate" title={a.error}>
                    {a.error ?? 'Connection error'}
                  </span>
                </span>
              )}
              <Link
                href={`/mail/accounts/${a.id}`}
                className="flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Inbox className="size-3.5" aria-hidden="true" />
                Open inbox
              </Link>
              <button
                type="button"
                disabled={pending}
                onClick={() => remove(a.id)}
                aria-label={`Remove ${a.accountEmail}`}
                className="flex size-6 items-center justify-center rounded text-muted-foreground transition-colors hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <form action={formAction} className="space-y-3 border-t border-border pt-5" noValidate>
        <p className="text-sm font-semibold">Add an account</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="ext-provider">Provider</Label>
            <select
              id="ext-provider"
              name="provider"
              value={provider}
              onChange={(e) => setProvider(e.target.value as ExternalAccountVM['provider'])}
              className="flex h-11 w-full rounded-[12px] border border-input bg-card px-3 text-sm shadow-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1"
            >
              {providers.map((p) => (
                <option key={p.provider} value={p.provider}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="ext-email">Email address</Label>
            <Input
              id="ext-email"
              name="accountEmail"
              type="email"
              autoComplete="off"
              placeholder="you@gmail.com"
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="ext-password">Password</Label>
            <Input
              id="ext-password"
              name="password"
              type="password"
              autoComplete="new-password"
              required
            />
            {selected?.passwordHint && (
              <p className="text-xs text-muted-foreground">{selected.passwordHint}</p>
            )}
          </div>
          <div className="space-y-2">
            <Label htmlFor="ext-name">Display name (optional)</Label>
            <Input id="ext-name" name="displayName" placeholder="Personal Gmail" />
          </div>
        </div>

        {selected?.needsServers && (
          <div className="grid gap-3 rounded-lg bg-secondary/50 p-3 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="ext-imap-host">IMAP host</Label>
              <Input id="ext-imap-host" name="imapHost" placeholder="imap.example.com" />
            </div>
            <div className="flex items-end gap-3">
              <div className="space-y-2">
                <Label htmlFor="ext-imap-port">IMAP port</Label>
                <Input id="ext-imap-port" name="imapPort" inputMode="numeric" defaultValue="993" />
              </div>
              <label className="flex h-11 items-center gap-2 text-sm">
                <input type="checkbox" name="imapSecure" defaultChecked className="size-4" />
                TLS
              </label>
            </div>
            <div className="space-y-2">
              <Label htmlFor="ext-smtp-host">SMTP host</Label>
              <Input id="ext-smtp-host" name="smtpHost" placeholder="smtp.example.com" />
            </div>
            <div className="flex items-end gap-3">
              <div className="space-y-2">
                <Label htmlFor="ext-smtp-port">SMTP port</Label>
                <Input id="ext-smtp-port" name="smtpPort" inputMode="numeric" defaultValue="465" />
              </div>
              <label className="flex h-11 items-center gap-2 text-sm">
                <input type="checkbox" name="smtpSecure" defaultChecked className="size-4" />
                TLS
              </label>
            </div>
          </div>
        )}

        <div className="flex items-center gap-3">
          <SubmitButton>Connect account</SubmitButton>
          <FormStatus result={state} />
        </div>
      </form>
    </div>
  );
}
