'use client';

import { Hash, Lock } from 'lucide-react';
import type { ConversationVM } from '../view-models';

/**
 * Slack-style "beginning of the conversation" intro, pinned at the top of a channel/DM timeline. It
 * greets you when a channel is fresh (replacing a bare empty state) and stays above the first message
 * once there is history. Pure presentation — derived entirely from the conversation the server already
 * sends (no stored "welcome" message polluting the thread).
 */
export function ChannelIntro({
  conversation,
  creatorName,
}: {
  conversation: ConversationVM;
  /** Resolved display name of the channel creator (from the org roster); falls back gracefully. */
  creatorName?: string;
}) {
  const { kind, title, visibility, createdAt } = conversation;
  // Fixed locale + UTC so the server (Node) and client (browser locale/TZ) render byte-identical text —
  // otherwise "July 4, 2026" (server en-US) vs "4 July 2026" (client) trips a React hydration mismatch.
  const created = new Date(createdAt).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });

  if (kind === 'dm') {
    return (
      <div className="mb-5 border-b border-border pb-5">
        <div className="mb-3 flex size-12 items-center justify-center rounded-full bg-sidebar-accent text-lg font-semibold text-sidebar-accent-foreground">
          {(title || '?').slice(0, 1).toUpperCase()}
        </div>
        <p className="font-serif text-2xl leading-tight">{title}</p>
        <p className="mt-1.5 text-sm text-muted-foreground">
          This is the very beginning of your direct message history with{' '}
          <span className="font-medium text-foreground">{title}</span>. Say hi 👋
        </p>
      </div>
    );
  }

  const isPrivate = visibility === 'private';
  const Icon = isPrivate ? Lock : Hash;
  const label = isPrivate ? title : `#${title}`;

  return (
    <div className="mb-5 border-b border-border pb-5">
      <div className="mb-3 flex size-12 items-center justify-center rounded-xl bg-sidebar-accent text-sidebar-accent-foreground">
        <Icon className="size-6" aria-hidden="true" />
      </div>
      <p className="font-serif text-2xl leading-tight">{label}</p>
      <p className="mt-1.5 text-sm text-muted-foreground">
        This is the very beginning of the{' '}
        <span className="font-medium text-foreground">{label}</span> channel.
        {creatorName ? ` ${creatorName} created it` : ' It was created'} on {created}. Say hi 👋 —
        add people or set a topic to get started.
      </p>
    </div>
  );
}
