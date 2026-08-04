'use client';

import { useCallback, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Input,
  Label,
  cn,
} from '@email-platform/ui';
import { CalendarDays, Check, Copy, Keyboard, Link2, Loader2, Plus, Video } from 'lucide-react';
import { createMeeting, resolveMeeting, scheduleMeeting, type MeetingView } from './actions';

export interface MeetHomeProps {
  /** The signed-in user's meetings (upcoming scheduled first, then recent links), server-loaded. */
  meetings: MeetingView[];
}

/** Format an ISO instant for list rows. Fixed locale so SSR and the browser agree byte-for-byte. */
function formatWhen(iso: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso));
}

/** A copy-to-clipboard button with the transient "Copied" confirmation. */
function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  const onCopy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard blocked — stay idle.
    }
  }, [text]);
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      aria-label={label}
      onClick={() => void onCopy()}
      className="gap-1.5"
    >
      {copied ? (
        <Check className="size-4 text-emerald-600" aria-hidden="true" />
      ) : (
        <Copy className="size-4" aria-hidden="true" />
      )}
      {copied ? 'Copied' : 'Copy link'}
    </Button>
  );
}

/**
 * The MEET home (Meet-style, our design tokens): "New meeting" (instant / link for later /
 * schedule), the "enter a code or link" join box, and the signed-in user's meetings list. Pure
 * orchestration — meetings are created by the server actions; the room lives at /mail/meet/<code>.
 */
export function MeetHome({ meetings }: MeetHomeProps) {
  const router = useRouter();
  const [busy, setBusy] = useState<'instant' | 'later' | null>(null);
  const [linkMeeting, setLinkMeeting] = useState<MeetingView | null>(null);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [joinInput, setJoinInput] = useState('');
  const [joinBusy, setJoinBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const startInstant = useCallback(async () => {
    setBusy('instant');
    setError(null);
    const result = await createMeeting();
    setBusy(null);
    if (!result.ok || !result.meeting) {
      setError(result.message ?? 'Could not create the meeting.');
      return;
    }
    router.push(result.meeting.path);
  }, [router]);

  const createForLater = useCallback(async () => {
    setBusy('later');
    setError(null);
    const result = await createMeeting();
    setBusy(null);
    if (!result.ok || !result.meeting) {
      setError(result.message ?? 'Could not create the meeting.');
      return;
    }
    setLinkMeeting(result.meeting);
  }, []);

  const join = useCallback(async () => {
    const input = joinInput.trim();
    if (!input || joinBusy) return;
    setJoinBusy(true);
    setError(null);
    const result = await resolveMeeting(input);
    setJoinBusy(false);
    if (!result.ok || !result.meeting) {
      setError(result.message ?? 'No meeting found for that code.');
      return;
    }
    router.push(result.meeting.path);
  }, [joinBusy, joinInput, router]);

  const { upcoming, recent } = useMemo(() => {
    const up = meetings.filter((m) => m.scheduledFor);
    const rest = meetings.filter((m) => !m.scheduledFor);
    return { upcoming: up, recent: rest };
  }, [meetings]);

  return (
    <div className="mx-auto flex h-full w-full max-w-3xl flex-col gap-8 overflow-y-auto p-6 sm:p-10">
      {/* ── Hero ───────────────────────────────────────────────────────────── */}
      <section className="flex flex-col items-center gap-3 pt-6 text-center sm:pt-12">
        <h1 className="font-serif text-3xl leading-tight sm:text-4xl">
          Video meetings for your team — and beyond
        </h1>
        <p className="max-w-md text-sm text-muted-foreground">
          Start an instant meeting, create a link to share — even with people outside your
          organisation — or schedule one on the calendar.
        </p>
        <div className="mt-3 flex w-full max-w-xl flex-col items-center gap-3 sm:flex-row sm:justify-center">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type="button" size="lg" className="gap-2" disabled={busy !== null}>
                {busy !== null ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Video className="size-4" aria-hidden="true" />
                )}
                New meeting
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              <DropdownMenuItem onSelect={() => void createForLater()}>
                <Link2 className="mr-2 size-4" aria-hidden="true" />
                Create a meeting for later
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => void startInstant()}>
                <Plus className="mr-2 size-4" aria-hidden="true" />
                Start an instant meeting
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setScheduleOpen(true)}>
                <CalendarDays className="mr-2 size-4" aria-hidden="true" />
                Schedule on the calendar
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <div className="flex w-full max-w-sm items-center gap-2">
            <div className="relative min-w-0 flex-1">
              <Keyboard
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                value={joinInput}
                placeholder="Enter a code or link"
                aria-label="Enter a meeting code or link"
                onChange={(e) => setJoinInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void join();
                }}
                className="pl-9"
              />
            </div>
            <Button
              type="button"
              variant="ghost"
              disabled={joinInput.trim().length === 0 || joinBusy}
              onClick={() => void join()}
            >
              {joinBusy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : 'Join'}
            </Button>
          </div>
        </div>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </section>

      {/* ── Meetings list ──────────────────────────────────────────────────── */}
      {(upcoming.length > 0 || recent.length > 0) && (
        <section className="space-y-6">
          {upcoming.length > 0 && (
            <div>
              <h2 className="mb-2 text-sm font-medium text-muted-foreground">Upcoming</h2>
              <ul className="space-y-2">
                {upcoming.map((m) => (
                  <MeetingRow key={m.code} meeting={m} />
                ))}
              </ul>
            </div>
          )}
          {recent.length > 0 && (
            <div>
              <h2 className="mb-2 text-sm font-medium text-muted-foreground">Meeting links</h2>
              <ul className="space-y-2">
                {recent.map((m) => (
                  <MeetingRow key={m.code} meeting={m} />
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      {/* ── "Here's your joining link" dialog (create for later) ───────────── */}
      <Dialog open={linkMeeting !== null} onOpenChange={(open) => !open && setLinkMeeting(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Here&apos;s your joining link</DialogTitle>
            <DialogDescription>
              Send this to people you want to meet with — including guests outside your
              organisation. They&apos;ll enter their name and join as unverified guests. Save it for
              later; the link doesn&apos;t expire.
            </DialogDescription>
          </DialogHeader>
          {linkMeeting && (
            <div className="flex items-center gap-2 rounded-lg bg-accent/60 px-3 py-2">
              <span className="min-w-0 flex-1 truncate text-sm">
                {linkMeeting.shareUrl.replace(/^https?:\/\//, '')}
              </span>
              <CopyButton text={linkMeeting.shareUrl} label="Copy joining link" />
            </div>
          )}
          {linkMeeting && (
            <Button type="button" className="w-full" onClick={() => router.push(linkMeeting.path)}>
              Start it now
            </Button>
          )}
        </DialogContent>
      </Dialog>

      <ScheduleDialog open={scheduleOpen} onOpenChange={setScheduleOpen} />
    </div>
  );
}

function MeetingRow({ meeting }: { meeting: MeetingView }) {
  const router = useRouter();
  return (
    <li className="flex items-center gap-3 rounded-xl border border-border bg-card px-3 py-2.5">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
        <Video className="size-4" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{meeting.title ?? 'Meeting'}</p>
        <p className="truncate text-xs text-muted-foreground" suppressHydrationWarning>
          {meeting.scheduledFor ? formatWhen(meeting.scheduledFor) : meeting.code}
        </p>
      </div>
      <CopyButton
        text={meeting.shareUrl}
        label={`Copy link for ${meeting.title ?? meeting.code}`}
      />
      <Button type="button" size="sm" onClick={() => router.push(meeting.path)}>
        Join
      </Button>
    </li>
  );
}

/** Local datetime-input helpers for the schedule dialog defaults. */
function toLocalInputValue(date: Date): string {
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function ScheduleDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [title, setTitle] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<MeetingView | null>(null);

  // Seed sensible defaults (next full hour, 30 minutes) each time the dialog opens.
  const onOpen = useCallback(
    (next: boolean) => {
      if (next) {
        const startAt = new Date();
        startAt.setMinutes(0, 0, 0);
        startAt.setHours(startAt.getHours() + 1);
        const endAt = new Date(startAt.getTime() + 30 * 60 * 1000);
        setTitle('');
        setStart(toLocalInputValue(startAt));
        setEnd(toLocalInputValue(endAt));
        setError(null);
        setCreated(null);
      }
      onOpenChange(next);
    },
    [onOpenChange],
  );

  const save = useCallback(async () => {
    if (saving) return;
    setSaving(true);
    setError(null);
    const result = await scheduleMeeting({
      title,
      start: start ? new Date(start).toISOString() : '',
      end: end ? new Date(end).toISOString() : '',
    });
    setSaving(false);
    if (!result.ok || !result.meeting) {
      setError(result.message ?? 'Could not schedule the meeting.');
      return;
    }
    setCreated(result.meeting);
    if (result.message) setError(result.message); // partial success (calendar write failed)
  }, [end, saving, start, title]);

  return (
    <Dialog open={open} onOpenChange={onOpen}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Schedule a meeting</DialogTitle>
          <DialogDescription>
            Creates the meeting link and adds an event to your calendar with the link attached.
          </DialogDescription>
        </DialogHeader>
        {created ? (
          <div className="space-y-3">
            <p className="text-sm">
              <span className="font-medium">{created.title ?? 'Meeting'}</span> is scheduled.
            </p>
            <div className="flex items-center gap-2 rounded-lg bg-accent/60 px-3 py-2">
              <span className="min-w-0 flex-1 truncate text-sm">
                {created.shareUrl.replace(/^https?:\/\//, '')}
              </span>
              <CopyButton text={created.shareUrl} label="Copy joining link" />
            </div>
            {error && <p className="text-xs text-muted-foreground">{error}</p>}
            <Button type="button" className="w-full" onClick={() => onOpen(false)}>
              Done
            </Button>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="meet-title">Title</Label>
              <Input
                id="meet-title"
                value={title}
                autoFocus
                placeholder="Design sync"
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="meet-start">Starts</Label>
                <Input
                  id="meet-start"
                  type="datetime-local"
                  value={start}
                  onChange={(e) => setStart(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="meet-end">Ends</Label>
                <Input
                  id="meet-end"
                  type="datetime-local"
                  value={end}
                  onChange={(e) => setEnd(e.target.value)}
                />
              </div>
            </div>
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            <Button
              type="button"
              className={cn('w-full', saving && 'opacity-80')}
              disabled={saving || title.trim().length === 0}
              onClick={() => void save()}
            >
              {saving ? (
                <>
                  <Loader2 className="mr-2 size-4 animate-spin" aria-hidden="true" />
                  Scheduling…
                </>
              ) : (
                'Schedule meeting'
              )}
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
