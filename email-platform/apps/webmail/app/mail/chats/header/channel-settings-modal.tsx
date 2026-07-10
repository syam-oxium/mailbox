'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  Textarea,
  cn,
} from '@email-platform/ui';
import { Hash, Lock } from 'lucide-react';
import {
  renameChannel,
  setChannelTopic,
  setChannelDescription,
  setChannelVisibility,
  archiveChannel,
  leaveChannel,
  deleteChannel,
} from '../actions';
import type { ConversationVM } from '../view-models';

export interface ChannelSettingsModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  conversation: ConversationVM;
}

/**
 * Channel settings modal (§2.1, §3.5): rename, set topic/description, toggle visibility, archive, and
 * leave. Each action is an independent server-action call with inline busy/error handling; archive and
 * leave route back to the chats root afterward. Slack layout, our tokens.
 */
export function ChannelSettingsModal({
  open,
  onOpenChange,
  conversation,
}: ChannelSettingsModalProps) {
  const router = useRouter();
  const [name, setName] = useState(conversation.title);
  const [topic, setTopic] = useState(conversation.topic);
  const [description, setDescription] = useState(conversation.description);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const run = async (
    key: string,
    fn: () => Promise<{ ok: boolean; message?: string }>,
    onOk?: () => void,
  ) => {
    if (busy) return;
    setBusy(key);
    setError(null);
    const result = await fn();
    setBusy(null);
    if (result.ok) {
      onOk?.();
    } else {
      setError(result.message ?? 'Something went wrong.');
    }
  };

  const goHome = () => {
    onOpenChange(false);
    router.push('/mail/chats');
  };

  const otherVisibility = conversation.visibility === 'public' ? 'private' : 'public';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-serif text-xl font-normal">Channel settings</DialogTitle>
          <DialogDescription>Manage #{conversation.title}.</DialogDescription>
        </DialogHeader>

        <div className="space-y-5">
          {/* Rename */}
          <div className="space-y-2">
            <Label htmlFor="settings-name">Name</Label>
            <div className="flex items-center gap-2">
              <div className="flex flex-1 items-center gap-1.5 rounded-md border border-border bg-card px-2">
                <Hash className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <Input
                  id="settings-name"
                  value={name}
                  className="border-0 bg-transparent px-0 shadow-none focus-visible:ring-0"
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
              <Button
                type="button"
                variant="secondary"
                disabled={busy === 'rename' || !name.trim() || name.trim() === conversation.title}
                onClick={() =>
                  void run(
                    'rename',
                    () => renameChannel(conversation.id, name.trim()),
                    () => router.refresh(),
                  )
                }
              >
                {busy === 'rename' ? 'Saving…' : 'Rename'}
              </Button>
            </div>
          </div>

          {/* Topic */}
          <div className="space-y-2">
            <Label htmlFor="settings-topic">Topic</Label>
            <div className="flex items-start gap-2">
              <Input
                id="settings-topic"
                value={topic}
                placeholder="Add a topic"
                className="flex-1"
                onChange={(e) => setTopic(e.target.value)}
              />
              <Button
                type="button"
                variant="secondary"
                disabled={busy === 'topic' || topic === conversation.topic}
                onClick={() => void run('topic', () => setChannelTopic(conversation.id, topic))}
              >
                {busy === 'topic' ? 'Saving…' : 'Save'}
              </Button>
            </div>
          </div>

          {/* Description */}
          <div className="space-y-2">
            <Label htmlFor="settings-description">Description</Label>
            <Textarea
              id="settings-description"
              value={description}
              placeholder="What's this channel about?"
              rows={2}
              className="resize-none"
              onChange={(e) => setDescription(e.target.value)}
            />
            <div className="flex justify-end">
              <Button
                type="button"
                variant="secondary"
                disabled={busy === 'description' || description === conversation.description}
                onClick={() =>
                  void run('description', () => setChannelDescription(conversation.id, description))
                }
              >
                {busy === 'description' ? 'Saving…' : 'Save description'}
              </Button>
            </div>
          </div>

          {/* Visibility */}
          <div className="flex items-center justify-between rounded-md border border-border p-3">
            <div className="flex items-center gap-2">
              {conversation.visibility === 'private' ? (
                <Lock className="size-4 text-muted-foreground" aria-hidden="true" />
              ) : (
                <Hash className="size-4 text-muted-foreground" aria-hidden="true" />
              )}
              <div>
                <p className="text-sm font-medium capitalize">{conversation.visibility} channel</p>
                <p className="text-xs text-muted-foreground">
                  {conversation.visibility === 'public'
                    ? 'Visible to the whole workspace.'
                    : 'Visible only to members.'}
                </p>
              </div>
            </div>
            <Button
              type="button"
              variant="outline"
              disabled={busy === 'visibility'}
              onClick={() =>
                void run(
                  'visibility',
                  () => setChannelVisibility(conversation.id, otherVisibility),
                  () => router.refresh(),
                )
              }
            >
              {busy === 'visibility' ? 'Saving…' : `Make ${otherVisibility}`}
            </Button>
          </div>

          {error && <p className="text-sm text-destructive">{error}</p>}

          {/* Danger zone */}
          <div className={cn('flex flex-wrap gap-2 border-t border-border pt-4')}>
            <Button
              type="button"
              variant="outline"
              disabled={busy === 'leave'}
              onClick={() => void run('leave', () => leaveChannel(conversation.id), goHome)}
            >
              {busy === 'leave' ? 'Leaving…' : 'Leave channel'}
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={busy === 'archive'}
              onClick={() => void run('archive', () => archiveChannel(conversation.id), goHome)}
            >
              {busy === 'archive' ? 'Archiving…' : 'Archive channel'}
            </Button>
          </div>

          {/* Admin-only hard delete (creator). Two-step so it is never a one-click mistake. */}
          {conversation.canDelete &&
            (confirmDelete ? (
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-destructive/40 bg-destructive/5 p-3">
                <p className="w-full text-sm font-medium">
                  Delete <span className="font-semibold">#{conversation.title}</span> for everyone?
                  All its messages are removed and this can’t be undone.
                </p>
                <Button
                  type="button"
                  variant="destructive"
                  disabled={busy === 'delete'}
                  onClick={() => void run('delete', () => deleteChannel(conversation.id), goHome)}
                >
                  {busy === 'delete' ? 'Deleting…' : 'Yes, delete for everyone'}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  disabled={busy === 'delete'}
                  onClick={() => setConfirmDelete(false)}
                >
                  Cancel
                </Button>
              </div>
            ) : (
              <Button
                type="button"
                variant="outline"
                className="border-destructive/50 text-destructive hover:bg-destructive/10"
                onClick={() => setConfirmDelete(true)}
              >
                Delete channel…
              </Button>
            ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
