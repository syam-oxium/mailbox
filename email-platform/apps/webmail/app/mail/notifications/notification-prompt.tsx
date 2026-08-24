'use client';

import { BellRing, Mail, Video } from 'lucide-react';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@email-platform/ui';

/**
 * The login-time "turn on notifications" prompt (CAP-NTF).
 *
 * Three answers, deliberately distinct:
 *  • Enable        — triggers the real browser permission request (from this click, a genuine user
 *                    gesture, which is the only context browsers accept).
 *  • Not now       — a soft no. Asked again on the next login.
 *  • Don't ask again — a hard no, stored per account, never asked again on any device.
 */
export function NotificationPrompt({
  open,
  busy,
  onEnable,
  onDismiss,
  onNever,
}: {
  open: boolean;
  busy: boolean;
  onEnable: () => void;
  onDismiss: () => void;
  onNever: () => void;
}) {
  return (
    // Closing via overlay/escape is the same soft "not now" — never the permanent choice, which
    // must always be explicit.
    <Dialog open={open} onOpenChange={(next) => !next && onDismiss()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <div className="mb-2 flex size-11 items-center justify-center rounded-full bg-primary/10 text-primary">
            <BellRing className="size-5" aria-hidden="true" />
          </div>
          <DialogTitle>Turn on notifications?</DialogTitle>
          <DialogDescription>
            Get notified in this browser so you don&apos;t miss anything while you&apos;re working
            in another tab.
          </DialogDescription>
        </DialogHeader>

        <ul className="space-y-3 text-sm">
          <li className="flex items-start gap-3">
            <Mail className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span>New email as it arrives</span>
          </li>
          <li className="flex items-start gap-3">
            <Video className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span>
              Huddle and meeting invitations, and huddles starting in your chats and channels —
              click the notification to join straight away
            </span>
          </li>
        </ul>

        <DialogFooter className="mt-2 flex-col gap-2 sm:flex-col sm:space-x-0">
          <Button onClick={onEnable} disabled={busy} className="w-full">
            {busy ? 'Waiting for your browser…' : 'Enable notifications'}
          </Button>
          <div className="flex w-full gap-2">
            <Button variant="ghost" onClick={onDismiss} disabled={busy} className="flex-1">
              Not now
            </Button>
            <Button
              variant="ghost"
              onClick={onNever}
              disabled={busy}
              className="flex-1 text-muted-foreground"
            >
              Don&apos;t ask again
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
