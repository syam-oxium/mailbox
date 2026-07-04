'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button, Popover, PopoverTrigger, PopoverContent, Switch, cn } from '@email-platform/ui';
import { Bell, BellOff, Check } from 'lucide-react';
import type { NotificationPref } from '@email-platform/chat';
import { setChannelNotificationPref, setChannelMuted } from '../actions';
import type { ConversationVM } from '../view-models';
import type { NotifyPermission } from '../realtime/use-notifications';

/** The three per-conversation notification choices, in menu order. */
const PREF_OPTIONS: { value: NotificationPref; label: string; hint: string }[] = [
  { value: 'all', label: 'All messages', hint: 'Notify on every new message' },
  { value: 'mentions', label: 'Mentions only', hint: 'Only when you are @-mentioned' },
  { value: 'none', label: 'Nothing', hint: 'No notifications from this conversation' },
];

export interface NotificationMenuProps {
  conversation: ConversationVM;
  /** Current desktop-notification permission (from `useNotifications`). */
  permission: NotifyPermission;
  /** Whether we may prompt for permission (permission === 'default'). */
  canRequestPermission: boolean;
  /** Request desktop-notification permission — only ever from this explicit toggle gesture. */
  onRequestPermission: () => void;
}

/**
 * Per-conversation notification menu (§3.4), opened from the channel header. Offers the three prefs
 * (All / Mentions only / Nothing → `setChannelNotificationPref`), a Mute toggle (`setChannelMuted`),
 * and an "Enable desktop notifications" toggle that requests browser permission ONLY on this explicit
 * gesture (never on load). Each write is an independent server action; the route revalidates so the
 * server-rendered pref/muted state stays fresh. Uses the Popover primitive — our tokens, Slack layout.
 */
export function NotificationMenu({
  conversation,
  permission,
  canRequestPermission,
  onRequestPermission,
}: NotificationMenuProps) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  const run = async (fn: () => Promise<{ ok: boolean }>) => {
    if (busy) return;
    setBusy(true);
    const result = await fn();
    setBusy(false);
    if (result.ok) router.refresh();
  };

  const choosePref = (pref: NotificationPref) => {
    if (pref === conversation.notificationPref) return;
    void run(() => setChannelNotificationPref(conversation.id, pref));
  };

  const toggleMuted = () => {
    void run(() => setChannelMuted(conversation.id, !conversation.muted));
  };

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Notification preferences"
          className="size-8 shrink-0"
        >
          {conversation.muted ? (
            <BellOff className="size-4" aria-hidden="true" />
          ) : (
            <Bell className="size-4" aria-hidden="true" />
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-64 p-1.5">
        <div role="menu" aria-label="Notification preferences" className="flex flex-col">
          <p className="px-2 pb-1 pt-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Notify me about
          </p>
          {PREF_OPTIONS.map((option) => {
            const selected = conversation.notificationPref === option.value;
            return (
              <button
                key={option.value}
                type="button"
                role="menuitemradio"
                aria-checked={selected}
                disabled={busy}
                onClick={() => choosePref(option.value)}
                className={cn(
                  'flex items-start gap-2 rounded-md px-2 py-1.5 text-left text-sm transition-colors hover:bg-sidebar-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  selected && 'font-medium',
                )}
              >
                <Check
                  className={cn('mt-0.5 size-4 shrink-0', selected ? 'opacity-100' : 'opacity-0')}
                  aria-hidden="true"
                />
                <span className="min-w-0">
                  <span className="block">{option.label}</span>
                  <span className="block text-xs text-muted-foreground">{option.hint}</span>
                </span>
              </button>
            );
          })}

          <div className="my-1 h-px bg-border" />

          <label className="flex items-center justify-between gap-2 rounded-md px-2 py-1.5 text-sm">
            <span>Mute conversation</span>
            <Switch
              checked={conversation.muted}
              disabled={busy}
              aria-label="Mute conversation"
              onCheckedChange={toggleMuted}
            />
          </label>

          <div className="my-1 h-px bg-border" />

          <div className="px-2 py-1.5">
            {permission === 'unsupported' ? (
              <p className="text-xs text-muted-foreground">
                Desktop notifications aren&apos;t supported in this browser.
              </p>
            ) : permission === 'granted' ? (
              <p className="text-xs text-muted-foreground">Desktop notifications are on.</p>
            ) : permission === 'denied' ? (
              <p className="text-xs text-muted-foreground">
                Desktop notifications are blocked in your browser settings.
              </p>
            ) : (
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm">Enable desktop notifications</span>
                <Switch
                  checked={false}
                  disabled={!canRequestPermission}
                  aria-label="Enable desktop notifications"
                  onCheckedChange={() => onRequestPermission()}
                />
              </div>
            )}
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
