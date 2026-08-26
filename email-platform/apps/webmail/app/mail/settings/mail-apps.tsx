'use client';

import { useState } from 'react';

export interface MailAppsVM {
  /** Advertised POP3/SMTP hostname, or null when this deployment has no protocol access yet. */
  host: string | null;
  username: string;
  popPort: number;
  smtpPort: number;
  smtpAltPort: number;
}

/** One read-only settings row with a copy button — nothing here is secret, just fiddly to type. */
function DetailRow({ label, value, hint }: { label: string; value: string; hint?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg bg-secondary/50 px-3 py-2.5 text-sm">
      <div className="min-w-0">
        <div className="text-xs text-muted-foreground">{label}</div>
        <div className="break-words font-mono text-sm">{value}</div>
        {hint ? <div className="text-xs text-muted-foreground">{hint}</div> : null}
      </div>
      <button
        type="button"
        className="shrink-0 rounded-md border border-border px-2.5 py-1 text-xs hover:bg-secondary"
        onClick={() => {
          void navigator.clipboard?.writeText(value).then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          });
        }}
      >
        {copied ? 'Copied' : 'Copy'}
      </button>
    </div>
  );
}

/**
 * "Use in other mail apps" — the server details a user types into iOS Mail / Outlook / Thunderbird
 * (Other → Add Mail Account → POP) to read and send this mailbox from any device.
 */
export function MailAppsPanel({ vm }: { vm: MailAppsVM }) {
  if (!vm.host) {
    return (
      <p className="text-sm text-muted-foreground">
        Mail-app access (POP3/SMTP) is not enabled on this deployment yet. Once the mail server
        hostname is configured, the settings to use in Apple Mail, Outlook, or Thunderbird appear
        here.
      </p>
    );
  }
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Read and send this mailbox from any mail app. On iPhone: Settings → Apps → Mail → Mail
        Accounts → Add Account → Other → Add Mail Account, enter your name, address, and password,
        then choose the <span className="font-medium text-foreground">POP</span> tab (IMAP is not
        available yet) and fill in the servers below.
      </p>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-2">
          <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Incoming mail server (POP3)
          </div>
          <DetailRow label="Host name" value={vm.host} />
          <DetailRow label="Port" value={String(vm.popPort)} hint="SSL/TLS: on" />
          <DetailRow label="User name" value={vm.username} hint="Your full email address" />
        </div>
        <div className="space-y-2">
          <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Outgoing mail server (SMTP)
          </div>
          <DetailRow label="Host name" value={vm.host} />
          <DetailRow
            label="Port"
            value={String(vm.smtpPort)}
            hint={`STARTTLS — or ${vm.smtpAltPort} with SSL/TLS. Authentication: required, same user name and password.`}
          />
          <DetailRow label="User name" value={vm.username} />
        </div>
      </div>

      <ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground">
        <li>The password is the one you sign in to this webmail with.</li>
        <li>Mail you send from the app also appears in your Sent folder here.</li>
        <li>
          Deleting a message in the app (with &ldquo;remove from server&rdquo; enabled) moves it to
          Trash here — nothing is destroyed.
        </li>
        <li>
          If your account still uses a temporary admin-issued password, sign in here and set your
          own password first — mail apps are refused until then.
        </li>
      </ul>
    </div>
  );
}
