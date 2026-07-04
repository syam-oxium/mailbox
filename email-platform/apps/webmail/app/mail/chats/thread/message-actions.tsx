'use client';

import { forwardRef, useState } from 'react';
import { cn, Popover, PopoverTrigger, PopoverContent } from '@email-platform/ui';
import { SmilePlus, MessageSquare, Pencil, Trash2, Pin, PinOff, Forward } from 'lucide-react';
import { EmojiPicker } from './emoji-picker';

export interface MessageActionsProps {
  /** Whether the signed-in user authored this message (gates edit/delete). */
  mine: boolean;
  /** Whether this message is pinned to its conversation (§4.1); flips Pin ⇄ Unpin. Any viewer may toggle. */
  pinned: boolean;
  onReact: (emoji: string) => void;
  onReply: () => void;
  onEdit: () => void;
  onDelete: () => void;
  /** Pin to / unpin from the channel (§4.1); NOT author-gated — any viewer who can see it may toggle. */
  onPin: () => void;
  onUnpin: () => void;
  /** Open the forward dialog for this message (§4.2). */
  onForward: () => void;
}

/**
 * The floating action bar shown on message hover (top-right). React opens the shared
 * {@link EmojiPicker}; reply opens the thread panel; Pin/Unpin (any viewer) and Forward are new
 * (§4.1/§4.2); edit/delete are only rendered for the author. Delete requires a two-step confirm so an
 * irreversible action never fires on a single click.
 */
export function MessageActions({
  mine,
  pinned,
  onReact,
  onReply,
  onEdit,
  onDelete,
  onPin,
  onUnpin,
  onForward,
}: MessageActionsProps) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);

  return (
    <div
      role="toolbar"
      aria-label="Message actions"
      className="flex items-center gap-0.5 rounded-md border border-border bg-card p-0.5 shadow-sm"
    >
      <Popover open={pickerOpen} onOpenChange={setPickerOpen}>
        <PopoverTrigger asChild>
          <ActionButton label="React" aria-haspopup="menu" aria-expanded={pickerOpen}>
            <SmilePlus className="size-4" aria-hidden="true" />
          </ActionButton>
        </PopoverTrigger>
        {/*
          Rendered through the Popover's portal so it escapes the message list's `overflow-auto`
          scroll container (which was slicing the picker in half) and flips on collision. The panel's
          own card styling lives in EmojiPicker, so strip the default popover chrome here.
        */}
        <PopoverContent
          align="end"
          sideOffset={6}
          className="w-auto border-0 bg-transparent p-0 shadow-none"
          // The picker owns focus/dismissal internally; let clicks inside its search box behave.
          onOpenAutoFocus={(e) => e.preventDefault()}
        >
          <EmojiPicker
            onSelect={(emoji) => {
              setPickerOpen(false);
              onReact(emoji);
            }}
            onClose={() => setPickerOpen(false)}
          />
        </PopoverContent>
      </Popover>

      <ActionButton label="Reply in thread" onClick={onReply}>
        <MessageSquare className="size-4" aria-hidden="true" />
      </ActionButton>

      {/* Pin/Unpin is available to ANY viewer who can see the conversation — not author-gated. */}
      {pinned ? (
        <ActionButton label="Unpin from channel" onClick={onUnpin}>
          <PinOff className="size-4" aria-hidden="true" />
        </ActionButton>
      ) : (
        <ActionButton label="Pin to channel" onClick={onPin}>
          <Pin className="size-4" aria-hidden="true" />
        </ActionButton>
      )}

      <ActionButton label="Forward message" onClick={onForward}>
        <Forward className="size-4" aria-hidden="true" />
      </ActionButton>

      {mine && (
        <ActionButton label="Edit message" onClick={onEdit}>
          <Pencil className="size-4" aria-hidden="true" />
        </ActionButton>
      )}

      {mine &&
        (confirming ? (
          <button
            type="button"
            onClick={() => {
              setConfirming(false);
              onDelete();
            }}
            onBlur={() => setConfirming(false)}
            className="rounded px-2 text-xs font-medium text-destructive hover:bg-destructive/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Confirm
          </button>
        ) : (
          <ActionButton label="Delete message" onClick={() => setConfirming(true)}>
            <Trash2 className="size-4" aria-hidden="true" />
          </ActionButton>
        ))}
    </div>
  );
}

// forwardRef so `PopoverTrigger asChild` can both inject its onClick (via Slot) AND land its anchor
// ref on the real <button> — otherwise React warns and the popover loses its positioning anchor.
const ActionButton = forwardRef<
  HTMLButtonElement,
  {
    label: string;
    onClick?: () => void;
    children: React.ReactNode;
  } & React.ComponentPropsWithoutRef<'button'>
>(function ActionButton({ label, onClick, children, ...rest }, ref) {
  return (
    <button
      ref={ref}
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className={cn(
        'flex size-7 items-center justify-center rounded text-muted-foreground transition-colors',
        'hover:bg-sidebar-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
      )}
      {...rest}
    >
      {children}
    </button>
  );
});
ActionButton.displayName = 'ActionButton';
