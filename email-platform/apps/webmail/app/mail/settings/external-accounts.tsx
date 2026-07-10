'use client';

import { useState, useTransition } from 'react';
import { useFormState } from 'react-dom';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Input, Label, cn } from '@email-platform/ui';
import { AlertCircle, Inbox, RefreshCw, X } from 'lucide-react';
import { addExternalAccount, removeExternalAccount } from '@app/lib/external-mail-actions';
import { EMPTY_RESULT } from '@app/lib/action-types';
import { SubmitButton, FormStatus } from '@app/components/form';
import type {
  ExternalAccountVM,
  ExternalOAuthProviderVM,
  ExternalProviderOptionVM,
} from '@app/lib/external-mail-types';

/** Colour token → dot background. Matches the set cycled by the service (ACCOUNT_COLORS). */
const COLOR_DOT: Record<string, string> = {
  primary: 'bg-primary',
  highlight: 'bg-highlight',
  success: 'bg-success',
  warning: 'bg-warning',
  destructive: 'bg-destructive',
};

/** Minimal inline brand marks so the sign-in buttons read instantly, with no external assets. */
function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" className="size-4 shrink-0" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.5 12.3c0-.9-.1-1.5-.3-2.3H12v4.3h6.5c-.1 1.1-.8 2.7-2.4 3.8l3.7 2.9c2.3-2.1 3.7-5.2 3.7-8.7z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.2 0 6-1.1 8-2.9l-3.8-3c-1 .7-2.4 1.2-4.2 1.2-3.2 0-5.9-2.1-6.9-5H1.2v3.1C3.2 21.3 7.3 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.1 14.3c-.2-.7-.4-1.5-.4-2.3s.1-1.6.4-2.3V6.6H1.2C.4 8.2 0 10 0 12s.4 3.8 1.2 5.4l3.9-3.1z"
      />
      <path
        fill="#EA4335"
        d="M12 4.7c1.8 0 3 .8 3.7 1.4l3.4-3.3C17.9 1 15.2 0 12 0 7.3 0 3.2 2.7 1.2 6.6l3.9 3.1c1-2.9 3.7-5 6.9-5z"
      />
    </svg>
  );
}

function MicrosoftMark() {
  return (
    <svg viewBox="0 0 24 24" className="size-4 shrink-0" aria-hidden="true">
      <rect width="11" height="11" x="0.5" y="0.5" fill="#F25022" />
      <rect width="11" height="11" x="12.5" y="0.5" fill="#7FBA00" />
      <rect width="11" height="11" x="0.5" y="12.5" fill="#00A4EF" />
      <rect width="11" height="11" x="12.5" y="12.5" fill="#FFB900" />
    </svg>
  );
}

/**
 * Settings card body for external email accounts (SYS-EXT-001). Gmail/Outlook connect through the
 * provider's own sign-in page (OAuth — the user grants mail access there and never types a password
 * here); other providers use the manual IMAP/SMTP form below. Also lists linked accounts with
 * open / reconnect / remove controls and shows the result of an OAuth redirect.
 */
export function ExternalAccountsManager({
  accounts,
  providers,
  oauthProviders,
  notice,
}: {
  accounts: ExternalAccountVM[];
  providers: ExternalProviderOptionVM[];
  oauthProviders: ExternalOAuthProviderVM[];
  /** Outcome of an OAuth connect redirect (`?mailConnected=` / `?mailError=`), if any. */
  notice?: { ok: boolean; message: string; detail?: string } | null;
}) {
  const router = useRouter();
  const [state, formAction] = useFormState(addExternalAccount, EMPTY_RESULT);
  const [provider, setProvider] = useState(providers[0]?.provider ?? 'custom');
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
      {notice && (
        <div
          role="status"
          className={cn(
            'space-y-1 rounded-lg px-3 py-2.5 text-sm',
            notice.ok ? 'bg-success/10 text-success' : 'bg-destructive/10 text-destructive',
          )}
        >
          <p>{notice.message}</p>
          {notice.detail && (
            <p className="break-words font-mono text-xs opacity-80">{notice.detail}</p>
          )}
        </div>
      )}

      {accounts.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No other accounts yet. Sign in with Google or Microsoft below — or connect any IMAP
          mailbox — to read and send its mail from here.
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
              {a.status === 'error' && a.authMethod === 'oauth' && (
                <a
                  href={`/api/mail/connect/${a.provider}`}
                  className="flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-primary transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <RefreshCw className="size-3.5" aria-hidden="true" />
                  Reconnect
                </a>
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

      {/* One-click OAuth connect: a full-page navigation to the provider's own login/consent page. */}
      <div className="space-y-2 border-t border-border pt-5">
        <p className="text-sm font-semibold">Add an account</p>
        <div className="flex flex-wrap gap-2">
          {oauthProviders.map((p) => {
            const mark = p.provider === 'gmail' ? <GoogleMark /> : <MicrosoftMark />;
            const label = p.provider === 'gmail' ? 'Sign in with Google' : 'Sign in with Microsoft';
            return p.configured ? (
              <a
                key={p.provider}
                href={`/api/mail/connect/${p.provider}`}
                className="inline-flex items-center gap-2 rounded-[10px] border border-border bg-card px-3.5 py-2 text-sm font-medium shadow-soft transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {mark}
                {label}
              </a>
            ) : (
              <span
                key={p.provider}
                title={`${p.label} sign-in is not set up on this deployment yet`}
                className="inline-flex cursor-not-allowed items-center gap-2 rounded-[10px] border border-border bg-card px-3.5 py-2 text-sm font-medium opacity-50"
              >
                {mark}
                {label}
                <span className="text-[10px] text-muted-foreground">(set up credentials)</span>
              </span>
            );
          })}
        </div>
        <p className="text-xs text-muted-foreground">
          You&apos;ll be taken to the provider to sign in and approve mailbox access — your password
          is never shared with this app.
        </p>
      </div>

      <form action={formAction} className="space-y-3 border-t border-border pt-5" noValidate>
        <p className="text-sm font-semibold">Other providers (IMAP/SMTP)</p>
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
              placeholder="you@example.com"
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
            <Input id="ext-name" name="displayName" placeholder="Personal mail" />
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
