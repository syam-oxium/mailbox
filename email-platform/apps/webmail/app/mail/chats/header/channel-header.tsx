'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Avatar, AvatarFallback, Button, Input, cn } from '@email-platform/ui';
import { Hash, Headphones, Lock, Settings, UserPlus, Users } from 'lucide-react';
import { avatarClass } from '@app/lib/ui-helpers';
import { setChannelTopic, joinChannel } from '../actions';
import type { ConversationVM, OrgUserVM } from '../view-models';
import type { NotifyPermission } from '../realtime/use-notifications';
import { PresenceDot } from '../presence-dot';
import { ChannelSettingsModal } from './channel-settings-modal';
import { AddCoworkersModal } from './add-coworkers-modal';
import { NotificationMenu } from './notification-menu';
import { PinnedPanel } from './pinned-panel';

/** 1–2 letter initials for an avatar fallback from a name or email. */
function initialsOf(seed: string): string {
  const parts = seed.split(/\s+/).filter(Boolean);
  const letters = parts.length > 1 ? parts[0]![0]! + parts[1]![0]! : seed.slice(0, 2);
  return letters.toUpperCase();
}

export interface ChannelHeaderProps {
  conversation: ConversationVM;
  orgUsers: OrgUserVM[];
  /**
   * Desktop-notification permission state (from `useNotifications`), for the notification menu.
   * Defaults to 'unsupported' so the header can render standalone (tests, storybook).
   */
  notifyPermission?: NotifyPermission;
  /** Whether the notification menu may prompt for permission (permission === 'default'). */
  canRequestNotifyPermission?: boolean;
  /** Request desktop-notification permission — invoked only from an explicit toggle in the menu. */
  onRequestNotifyPermission?: () => void;
  /**
   * DM peer online state (§3.3): true/false renders a presence dot on the header avatar and a
   * label under the DM name; undefined = unknown (no dot). Ignored for channels.
   */
  peerOnline?: boolean;
  /** Jump to a pinned message in the timeline (§4.1); the shell scrolls its row into view. */
  onJumpToMessage?: (messageId: string) => void;
  /** Whether a huddle is live in this conversation (§5.5) — flips the button to a green "Join". */
  huddleActive?: boolean;
  /** Active-participant count for the live-huddle badge ("Join huddle · N"); ignored when idle. */
  huddleParticipantCount?: number;
  /** Start (or join) the huddle: the shell mints a ticket and mounts the dock. */
  onStartHuddle?: () => void;
}

/**
 * The center-pane header (§2.1, §3.5): channel `# name` (or DM peer) + inline-editable topic + member
 * count + a settings '…' button + a "Huddle" button that starts a call (green "Join huddle · N" when
 * one is already live, §5.5). When the signed-in user is NOT a member of a PUBLIC channel, a Join
 * button appears (`joinChannel`). DMs show the peer avatar and no channel management. Slack layout.
 */
export function ChannelHeader({
  conversation,
  orgUsers,
  notifyPermission = 'unsupported',
  canRequestNotifyPermission = false,
  onRequestNotifyPermission = () => {},
  peerOnline,
  onJumpToMessage = () => {},
  huddleActive = false,
  huddleParticipantCount = 0,
  onStartHuddle = () => {},
}: ChannelHeaderProps) {
  const router = useRouter();
  const isChannel = conversation.kind === 'channel';
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [editingTopic, setEditingTopic] = useState(false);
  const [topic, setTopic] = useState(conversation.topic);
  const [joining, setJoining] = useState(false);

  useEffect(() => {
    setTopic(conversation.topic);
    setEditingTopic(false);
  }, [conversation.id, conversation.topic]);

  const canJoin = isChannel && conversation.visibility === 'public' && !conversation.isMember;

  const commitTopic = async () => {
    setEditingTopic(false);
    if (topic === conversation.topic) return;
    const result = await setChannelTopic(conversation.id, topic);
    if (!result.ok) setTopic(conversation.topic);
  };

  const join = async () => {
    if (joining) return;
    setJoining(true);
    const result = await joinChannel(conversation.id);
    setJoining(false);
    if (result.ok) router.refresh();
  };

  return (
    <div className="flex items-center gap-3 border-b border-border px-4 py-3 md:px-6">
      {isChannel ? (
        <span className="flex size-8 shrink-0 items-center justify-center text-muted-foreground">
          {conversation.visibility === 'private' ? (
            <Lock className="size-4" aria-hidden="true" />
          ) : (
            <Hash className="size-4" aria-hidden="true" />
          )}
        </span>
      ) : (
        <span className="relative shrink-0">
          <Avatar className="size-8">
            <AvatarFallback
              className={cn(
                'text-[11px] font-semibold',
                avatarClass(conversation.peerEmail || conversation.title),
              )}
            >
              {initialsOf(conversation.title)}
            </AvatarFallback>
          </Avatar>
          {peerOnline !== undefined && (
            <PresenceDot
              online={peerOnline}
              label={conversation.title}
              className="absolute -bottom-0.5 -right-0.5"
            />
          )}
        </span>
      )}

      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold leading-tight">
          {isChannel ? `#${conversation.title}` : conversation.title}
        </p>
        {isChannel ? (
          editingTopic ? (
            <Input
              autoFocus
              value={topic}
              aria-label="Channel topic"
              placeholder="Add a topic"
              className="mt-0.5 h-6 max-w-md border-0 bg-transparent px-0 text-xs shadow-none focus-visible:ring-0"
              onChange={(e) => setTopic(e.target.value)}
              onBlur={() => void commitTopic()}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void commitTopic();
                } else if (e.key === 'Escape') {
                  setTopic(conversation.topic);
                  setEditingTopic(false);
                }
              }}
            />
          ) : (
            <button
              type="button"
              onClick={() => setEditingTopic(true)}
              className="mt-0.5 max-w-md truncate rounded text-left text-xs text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {conversation.topic || 'Add a topic'}
            </button>
          )
        ) : (
          <p className="truncate text-xs text-muted-foreground">
            {peerOnline !== undefined && (
              <span className={cn('font-medium', peerOnline ? 'text-emerald-600' : '')}>
                {peerOnline ? 'Active' : 'Away'}
                <span aria-hidden="true"> · </span>
              </span>
            )}
            {conversation.peerEmail}
          </p>
        )}
      </div>

      {isChannel && (
        <span
          className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground"
          aria-label={`${conversation.memberCount} members`}
        >
          <Users className="size-3.5" aria-hidden="true" />
          {conversation.memberCount}
        </span>
      )}

      {huddleActive ? (
        <Button
          type="button"
          size="sm"
          onClick={onStartHuddle}
          title="Join the live huddle"
          className="shrink-0 gap-1.5 bg-emerald-600 text-white hover:bg-emerald-600/90"
        >
          <Headphones className="size-4" aria-hidden="true" />
          Join huddle · {huddleParticipantCount}
        </Button>
      ) : (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onStartHuddle}
          title="Start a huddle"
          className="shrink-0 gap-1.5"
        >
          <Headphones className="size-4" aria-hidden="true" />
          Huddle
        </Button>
      )}

      {canJoin && (
        <Button
          type="button"
          size="sm"
          disabled={joining}
          onClick={() => void join()}
          className="shrink-0"
        >
          {joining ? 'Joining…' : 'Join'}
        </Button>
      )}

      {(conversation.pinnedMessageIds?.length ?? 0) > 0 && (
        <PinnedPanel
          conversationId={conversation.id}
          count={conversation.pinnedMessageIds?.length ?? 0}
          onJumpToMessage={onJumpToMessage}
        />
      )}

      <NotificationMenu
        conversation={conversation}
        permission={notifyPermission}
        canRequestPermission={canRequestNotifyPermission}
        onRequestPermission={onRequestNotifyPermission}
      />

      {isChannel && (
        <>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Add coworkers"
            className="size-8 shrink-0"
            onClick={() => setAddOpen(true)}
          >
            <UserPlus className="size-4" aria-hidden="true" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Channel settings"
            className="size-8 shrink-0"
            onClick={() => setSettingsOpen(true)}
          >
            <Settings className="size-4" aria-hidden="true" />
          </Button>
          <ChannelSettingsModal
            open={settingsOpen}
            onOpenChange={setSettingsOpen}
            conversation={conversation}
          />
          <AddCoworkersModal
            open={addOpen}
            onOpenChange={setAddOpen}
            conversationId={conversation.id}
            channelName={conversation.title}
            orgUsers={orgUsers}
            memberEmails={conversation.memberEmails}
          />
        </>
      )}
    </div>
  );
}
