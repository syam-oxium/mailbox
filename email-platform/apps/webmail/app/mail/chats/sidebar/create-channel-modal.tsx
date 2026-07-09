'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  cn,
} from '@email-platform/ui';
import { Hash, Lock, Check } from 'lucide-react';
import { createChannel, moveConversationToSectionAction } from '../actions';

export interface CreateChannelModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /**
   * When set, the new channel is filed straight into this custom sidebar section (the per-section
   * "+" flow) — no create-then-move dance. Omitted for the plain Channels "+" button.
   */
  sectionId?: string;
  /** The target section's display name, echoed in the dialog copy so the destination is obvious. */
  sectionName?: string;
}

type Step = 'name' | 'visibility';
type Visibility = 'public' | 'private';

const MAX_LEN = 80;

/**
 * Slack-style channel slug as you type: lowercase, spaces → hyphens, drop anything but [a-z0-9-].
 * Kept permissive mid-type (leading/trailing hyphens allowed) so typing feels natural; the final
 * name is cleaned in `channelName` before it's sent to the action.
 */
function slugify(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9-]/g, '')
    .slice(0, MAX_LEN);
}

/**
 * 2-step "Create a channel" popup (§2.1), rendered in the design-system `Dialog` (centered, dimmed
 * backdrop, float shadow, fade/zoom in). Step 1 collects the name as a live-slugged `#handle`, Step 2
 * picks Public vs Private. On create it calls `createChannel(name, { visibility })` and routes to the
 * new channel. Resets to Step 1 whenever it re-opens.
 */
export function CreateChannelModal({
  open,
  onOpenChange,
  sectionId,
  sectionName,
}: CreateChannelModalProps) {
  const router = useRouter();
  const [step, setStep] = useState<Step>('name');
  const [name, setName] = useState('');
  const [visibility, setVisibility] = useState<Visibility>('public');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reset = () => {
    setStep('name');
    setName('');
    setVisibility('public');
    setBusy(false);
    setError(null);
  };

  const handleOpenChange = (next: boolean) => {
    if (!next) reset();
    onOpenChange(next);
  };

  // The name actually created: trim stray leading/trailing hyphens left while typing.
  const channelName = useMemo(() => name.replace(/^-+|-+$/g, ''), [name]);
  const canContinue = channelName.length > 0;

  const create = async () => {
    if (!canContinue || busy) return;
    setBusy(true);
    setError(null);
    const result = await createChannel(channelName, { visibility });
    if (result.ok && result.id) {
      // Per-section create: file the fresh channel into the target section before navigating, so it
      // appears there (not in the default Channels group) on the very first render.
      if (sectionId) await moveConversationToSectionAction(result.id, sectionId);
      setBusy(false);
      handleOpenChange(false);
      router.push(`/mail/chats?c=${encodeURIComponent(result.id)}`);
    } else {
      setBusy(false);
      setError('Could not create the channel. Try a different name.');
    }
  };

  const HeaderIcon = step === 'visibility' && visibility === 'private' ? Lock : Hash;

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <div className="flex items-center gap-3 text-left">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <HeaderIcon className="size-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <DialogTitle className="font-serif text-xl font-normal">Create a channel</DialogTitle>
              <DialogDescription className="mt-0.5">
                {step === 'name'
                  ? sectionName
                    ? `New channel in your "${sectionName}" section.`
                    : 'Channels are where your team gets things done.'
                  : 'Choose who can find and join this channel.'}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        {step === 'name' ? (
          <div className="space-y-2">
            <Label
              htmlFor="create-channel-name"
              className="text-xs font-medium text-muted-foreground"
            >
              Name
            </Label>
            <div className="flex items-center gap-2 rounded-lg border border-border bg-card px-3 transition focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/20">
              <Hash className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <Input
                id="create-channel-name"
                autoFocus
                value={name}
                placeholder="plan-budget"
                maxLength={MAX_LEN}
                className="h-11 border-0 bg-transparent px-0 text-base shadow-none focus-visible:ring-0"
                onChange={(e) => setName(slugify(e.target.value))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && canContinue) {
                    e.preventDefault();
                    setStep('visibility');
                  }
                }}
              />
              <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                {name.length}/{MAX_LEN}
              </span>
            </div>
            <p className="text-xs text-muted-foreground">
              Lowercase, no spaces — use hyphens to separate words.
            </p>
          </div>
        ) : (
          <fieldset className="space-y-2">
            <legend className="sr-only">Visibility</legend>
            {(['public', 'private'] as const).map((option) => {
              const Icon = option === 'public' ? Hash : Lock;
              const selected = visibility === option;
              return (
                <button
                  key={option}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setVisibility(option)}
                  className={cn(
                    'flex w-full items-center gap-3 rounded-lg border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    selected
                      ? 'border-primary bg-sidebar-accent'
                      : 'border-border hover:bg-sidebar-accent/60',
                  )}
                >
                  <span
                    className={cn(
                      'flex size-9 shrink-0 items-center justify-center rounded-lg',
                      selected ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground',
                    )}
                  >
                    <Icon className="size-4" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium capitalize">{option}</span>
                    <span className="block text-xs text-muted-foreground">
                      {option === 'public'
                        ? 'Anyone in your workspace can view and join.'
                        : 'Only invited members can view and join.'}
                    </span>
                  </span>
                  <span
                    className={cn(
                      'flex size-5 shrink-0 items-center justify-center rounded-full border transition-colors',
                      selected
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-border',
                    )}
                  >
                    {selected && <Check className="size-3" aria-hidden="true" />}
                  </span>
                </button>
              );
            })}
            {channelName && (
              <p className="pt-1 text-xs text-muted-foreground">
                Creating <span className="font-medium text-foreground">#{channelName}</span>
              </p>
            )}
          </fieldset>
        )}

        {error && <p className="text-sm text-destructive">{error}</p>}

        <DialogFooter className="gap-3 sm:items-center sm:justify-between">
          <div className="flex items-center justify-center gap-1.5" aria-hidden="true">
            <span
              className={cn(
                'h-1.5 rounded-full transition-all',
                step === 'name' ? 'w-5 bg-primary' : 'w-1.5 bg-border',
              )}
            />
            <span
              className={cn(
                'h-1.5 rounded-full transition-all',
                step === 'visibility' ? 'w-5 bg-primary' : 'w-1.5 bg-border',
              )}
            />
          </div>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            {step === 'name' ? (
              <Button type="button" disabled={!canContinue} onClick={() => setStep('visibility')}>
                Next
              </Button>
            ) : (
              <>
                <Button type="button" variant="ghost" onClick={() => setStep('name')}>
                  Back
                </Button>
                <Button type="button" disabled={!canContinue || busy} onClick={() => void create()}>
                  {busy ? 'Creating…' : 'Create'}
                </Button>
              </>
            )}
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
