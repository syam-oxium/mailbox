'use client';

import { useCallback, useEffect, useState, useTransition } from 'react';
import Link from 'next/link';
import {
  Button,
  cn,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Input,
  Separator,
  Sheet,
  SheetContent,
  SheetTitle,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
} from '@email-platform/ui';
import {
  Archive,
  ArrowUpRight,
  CornerDownRight,
  ExternalLink,
  Link2,
  MoreHorizontal,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  activitySentence,
  displayName,
  RELATION_LABEL,
  timeAgo,
  type ItemDetailVM,
  type RelationType,
} from '../work-lib';
import {
  addCommentAction,
  addLinkAction,
  addRelationAction,
  archiveItemAction,
  createItemAction,
  deleteCommentAction,
  deleteItemAction,
  getItemDetailAction,
  removeLinkAction,
  removeRelationAction,
  updateItemAction,
} from '../work-actions';
import { useWork } from './work-context';
import { MemberAvatar, PriorityIcon, StateDot } from './atoms';
import {
  AssigneeSelect,
  CycleSelect,
  DatesSelect,
  EstimateSelect,
  LabelSelect,
  ModuleSelect,
  PrioritySelect,
  StateSelect,
} from './property-selects';

/**
 * Slide-over detail panel (peek) for one work item: editable title/description, the full
 * property rail, sub-items, relations, links, and a comments + activity feed. Opens from any
 * view via WorkContext; data loads through the getItemDetailAction RPC.
 */
export function ItemPeek() {
  const { peekItemId, closePeek, refresh, members, items } = useWork();
  const [detail, setDetail] = useState<ItemDetailVM | null>(null);
  const [pending, startTransition] = useTransition();

  const reload = useCallback(() => {
    if (!peekItemId) return;
    void getItemDetailAction(peekItemId).then((d) => setDetail(d));
  }, [peekItemId]);

  useEffect(() => {
    setDetail(null);
    reload();
  }, [reload]);

  // Server-rendered views revalidate under us; refetch so the panel matches row edits.
  useEffect(() => {
    if (peekItemId) reload();
  }, [items, peekItemId, reload]);

  const run = (fn: () => Promise<unknown>) =>
    startTransition(async () => {
      await fn();
      reload();
      refresh();
    });

  const open = Boolean(peekItemId);
  const item = detail?.item;

  return (
    <Sheet open={open} onOpenChange={(next) => !next && closePeek()}>
      <SheetContent
        side="right"
        className="flex w-full flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl"
      >
        {!item ? (
          <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
            Loading…
          </div>
        ) : (
          <>
            <header className="flex items-center gap-2 border-b border-border px-4 py-3">
              <SheetTitle className="flex-1 truncate font-mono text-xs font-normal text-muted-foreground">
                {item.key}
              </SheetTitle>
              <Link
                href={`/mail/tasks/projects/${item.projectId}/items/${item.id}`}
                className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
                aria-label="Open full page"
              >
                <ArrowUpRight className="size-4" aria-hidden="true" />
              </Link>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon-sm" aria-label="Item actions">
                    <MoreHorizontal className="size-4" aria-hidden="true" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onSelect={() => run(() => archiveItemAction(item.id))}>
                    <Archive className="mr-2 size-3.5" aria-hidden="true" />
                    Archive
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    className="text-destructive focus:text-destructive"
                    onSelect={() => {
                      closePeek();
                      startTransition(async () => {
                        await deleteItemAction(item.id);
                        refresh();
                      });
                    }}
                  >
                    <Trash2 className="mr-2 size-3.5" aria-hidden="true" />
                    Delete
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
              <Button variant="ghost" size="icon-sm" aria-label="Close" onClick={closePeek}>
                <X className="size-4" aria-hidden="true" />
              </Button>
            </header>

            <div className="flex-1 overflow-y-auto scrollbar-soft">
              <div className="space-y-5 px-4 py-4">
                {detail.parent && (
                  <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <CornerDownRight className="size-3.5" aria-hidden="true" />
                    Sub-item of <span className="font-mono">{detail.parent.key}</span>{' '}
                    {detail.parent.title}
                  </p>
                )}
                <TitleEditor
                  key={item.id + item.title}
                  title={item.title}
                  onSave={(title) => run(() => updateItemAction(item.id, { title }))}
                />
                <DescriptionEditor
                  key={`${item.id}-desc`}
                  value={item.description ?? ''}
                  onSave={(description) => run(() => updateItemAction(item.id, { description }))}
                />

                <div className="flex flex-wrap gap-1.5" aria-label="Properties">
                  <StateSelect item={item} />
                  <PrioritySelect item={item} />
                  <AssigneeSelect item={item} />
                  <LabelSelect item={item} />
                  <DatesSelect item={item} />
                  <CycleSelect item={item} />
                  <ModuleSelect item={item} />
                  <EstimateSelect item={item} />
                </div>

                <SubItems detail={detail} run={run} />
                <Relations detail={detail} run={run} />
                <Links detail={detail} run={run} />

                <Separator />
                <Feed detail={detail} run={run} pendingBusy={pending} membersList={members} />
              </div>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

function TitleEditor({ title, onSave }: { title: string; onSave: (title: string) => void }) {
  const [value, setValue] = useState(title);
  return (
    <Textarea
      value={value}
      rows={1}
      onChange={(e) => setValue(e.target.value)}
      onBlur={() => {
        const next = value.trim();
        if (next && next !== title) onSave(next);
      }}
      className="min-h-0 resize-none border-none p-0 text-lg font-semibold leading-snug shadow-none focus-visible:ring-0"
      aria-label="Title"
    />
  );
}

function DescriptionEditor({ value, onSave }: { value: string; onSave: (v: string) => void }) {
  const [draft, setDraft] = useState(value);
  return (
    <Textarea
      value={draft}
      placeholder="Add a description…"
      rows={3}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        if (draft !== value) onSave(draft);
      }}
      className="min-h-20 resize-y text-sm"
      aria-label="Description"
    />
  );
}

function SectionHeading({ children }: { children: React.ReactNode }) {
  return (
    <h4 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
      {children}
    </h4>
  );
}

function SubItems({
  detail,
  run,
}: {
  detail: ItemDetailVM;
  run: (fn: () => Promise<unknown>) => void;
}) {
  const { states, openItem } = useWork();
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState('');
  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between">
        <SectionHeading>Sub-items ({detail.children.length})</SectionHeading>
        <Button
          variant="ghost"
          size="sm"
          className="h-6 gap-1 text-xs"
          onClick={() => setAdding(true)}
        >
          <Plus className="size-3" aria-hidden="true" />
          Add
        </Button>
      </div>
      {detail.children.length > 0 && (
        <div className="overflow-hidden rounded-lg border border-border">
          {detail.children.map((child) => {
            const state = states.find((s) => s.id === child.stateId);
            return (
              <button
                key={child.id}
                type="button"
                onClick={() => openItem(child.id)}
                className="flex w-full items-center gap-2 border-b border-border bg-card px-2.5 py-1.5 text-left text-sm last:border-0 hover:bg-accent/50"
              >
                {state && <StateDot group={state.group} color={state.color} />}
                <span className="font-mono text-[10px] text-muted-foreground">{child.key}</span>
                <span className="truncate">{child.title}</span>
                <PriorityIcon priority={child.priority} className="ml-auto" />
              </button>
            );
          })}
        </div>
      )}
      {adding && (
        <Input
          autoFocus
          value={title}
          placeholder="Sub-item title…"
          onChange={(e) => setTitle(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && title.trim()) {
              run(() =>
                createItemAction(detail.item.projectId, {
                  title: title.trim(),
                  parentId: detail.item.id,
                }),
              );
              setTitle('');
              setAdding(false);
            }
            if (e.key === 'Escape') setAdding(false);
          }}
          className="h-8 text-sm"
          aria-label="New sub-item title"
        />
      )}
    </section>
  );
}

function Relations({
  detail,
  run,
}: {
  detail: ItemDetailVM;
  run: (fn: () => Promise<unknown>) => void;
}) {
  const { items, openItem } = useWork();
  const candidates = items.filter((i) => i.id !== detail.item.id);
  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between">
        <SectionHeading>Relations ({detail.relations.length})</SectionHeading>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="sm" className="h-6 gap-1 text-xs">
              <Plus className="size-3" aria-hidden="true" />
              Add
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="max-h-72 w-72 overflow-y-auto">
            {(['blocks', 'blocked_by', 'relates_to', 'duplicate_of'] as RelationType[]).map(
              (type) => (
                <div key={type}>
                  <DropdownMenuLabel>{RELATION_LABEL[type]}</DropdownMenuLabel>
                  {candidates.slice(0, 8).map((c) => (
                    <DropdownMenuItem
                      key={`${type}-${c.id}`}
                      onSelect={() => run(() => addRelationAction(detail.item.id, type, c.id))}
                    >
                      <span className="mr-2 font-mono text-[10px] text-muted-foreground">
                        {c.key}
                      </span>
                      <span className="truncate">{c.title}</span>
                    </DropdownMenuItem>
                  ))}
                  <DropdownMenuSeparator />
                </div>
              ),
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {detail.relations.map((rel) => (
        <div
          key={`${rel.type}-${rel.item.id}`}
          className="flex items-center gap-2 rounded-lg border border-border bg-card px-2.5 py-1.5 text-sm"
        >
          <span className="text-xs text-muted-foreground">{RELATION_LABEL[rel.type]}</span>
          <button
            type="button"
            onClick={() => openItem(rel.item.id)}
            className="flex min-w-0 items-center gap-1.5 hover:underline"
          >
            <span
              className="size-2 rounded-full"
              style={{ backgroundColor: rel.item.stateColor }}
              aria-hidden="true"
            />
            <span className="font-mono text-[10px] text-muted-foreground">{rel.item.key}</span>
            <span className="truncate">{rel.item.title}</span>
          </button>
          <Button
            variant="ghost"
            size="icon-sm"
            className="ml-auto size-6"
            aria-label="Remove relation"
            onClick={() => run(() => removeRelationAction(detail.item.id, rel.type, rel.item.id))}
          >
            <X className="size-3" aria-hidden="true" />
          </Button>
        </div>
      ))}
    </section>
  );
}

function Links({
  detail,
  run,
}: {
  detail: ItemDetailVM;
  run: (fn: () => Promise<unknown>) => void;
}) {
  const [adding, setAdding] = useState(false);
  const [url, setUrl] = useState('');
  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between">
        <SectionHeading>Links ({detail.links.length})</SectionHeading>
        <Button
          variant="ghost"
          size="sm"
          className="h-6 gap-1 text-xs"
          onClick={() => setAdding(true)}
        >
          <Link2 className="size-3" aria-hidden="true" />
          Add
        </Button>
      </div>
      {detail.links.map((link) => (
        <div
          key={link.id}
          className="flex items-center gap-2 rounded-lg border border-border bg-card px-2.5 py-1.5 text-sm"
        >
          <ExternalLink className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <a
            href={link.url}
            target="_blank"
            rel="noreferrer noopener"
            className="min-w-0 truncate hover:underline"
          >
            {link.title || link.url}
          </a>
          <Button
            variant="ghost"
            size="icon-sm"
            className="ml-auto size-6"
            aria-label="Remove link"
            onClick={() => run(() => removeLinkAction(detail.item.id, link.id))}
          >
            <X className="size-3" aria-hidden="true" />
          </Button>
        </div>
      ))}
      {adding && (
        <Input
          autoFocus
          value={url}
          placeholder="https://…"
          onChange={(e) => setUrl(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && url.trim()) {
              run(() => addLinkAction(detail.item.id, { url: url.trim() }));
              setUrl('');
              setAdding(false);
            }
            if (e.key === 'Escape') setAdding(false);
          }}
          className="h-8 text-sm"
          aria-label="Link URL"
        />
      )}
    </section>
  );
}

function Feed({
  detail,
  run,
  pendingBusy,
  membersList,
}: {
  detail: ItemDetailVM;
  run: (fn: () => Promise<unknown>) => void;
  pendingBusy: boolean;
  membersList: { id: string; name: string }[];
}) {
  const [comment, setComment] = useState('');
  const nameOf = (id: string) =>
    displayName(
      membersList.find((m) => m.id === id),
      id,
    );
  const feed = [
    ...detail.comments.map((c) => ({ kind: 'comment' as const, at: c.createdAt, comment: c })),
    ...detail.activity.map((a) => ({ kind: 'activity' as const, at: a.at, activity: a })),
  ].sort((a, b) => a.at.localeCompare(b.at));

  const submit = () => {
    const body = comment.trim();
    if (!body) return;
    run(() => addCommentAction(detail.item.id, body));
    setComment('');
  };

  return (
    <section className="space-y-3">
      <Tabs defaultValue="all">
        <div className="flex items-center justify-between">
          <SectionHeading>Activity</SectionHeading>
          <TabsList className="h-7">
            <TabsTrigger value="all" className="h-6 px-2 text-xs">
              All
            </TabsTrigger>
            <TabsTrigger value="comments" className="h-6 px-2 text-xs">
              Comments
            </TabsTrigger>
          </TabsList>
        </div>
        <TabsContent value="all" className="mt-3 space-y-3">
          <FeedEntries feed={feed} nameOf={nameOf} run={run} membersList={membersList} />
        </TabsContent>
        <TabsContent value="comments" className="mt-3 space-y-3">
          <FeedEntries
            feed={feed.filter((f) => f.kind === 'comment')}
            nameOf={nameOf}
            run={run}
            membersList={membersList}
          />
        </TabsContent>
      </Tabs>
      <div className="flex items-start gap-2">
        <Textarea
          value={comment}
          rows={2}
          placeholder="Leave a comment… (Enter to send)"
          onChange={(e) => setComment(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              submit();
            }
          }}
          className="min-h-16 flex-1 text-sm"
          aria-label="New comment"
        />
        <Button size="sm" onClick={submit} disabled={pendingBusy || !comment.trim()}>
          Send
        </Button>
      </div>
    </section>
  );
}

function FeedEntries({
  feed,
  nameOf,
  run,
  membersList,
}: {
  feed: Array<
    | { kind: 'comment'; at: string; comment: ItemDetailVM['comments'][number] }
    | { kind: 'activity'; at: string; activity: ItemDetailVM['activity'][number] }
  >;
  nameOf: (id: string) => string;
  run: (fn: () => Promise<unknown>) => void;
  membersList: { id: string; name: string }[];
}) {
  if (feed.length === 0) {
    return <p className="text-xs text-muted-foreground">No activity yet.</p>;
  }
  return (
    <ol className="space-y-3">
      {feed.map((entry) =>
        entry.kind === 'comment' ? (
          <li key={entry.comment.id} className="flex gap-2.5">
            <MemberAvatar id={entry.comment.authorId} members={membersList} />
            <div className="min-w-0 flex-1 rounded-xl border border-border bg-card px-3 py-2">
              <p className="flex items-baseline gap-2 text-xs">
                <span className="font-medium">{nameOf(entry.comment.authorId)}</span>
                <span className="text-muted-foreground">
                  {timeAgo(entry.comment.createdAt)}
                  {entry.comment.editedAt && ' · edited'}
                </span>
                <button
                  type="button"
                  className="ml-auto text-muted-foreground hover:text-destructive"
                  aria-label="Delete comment"
                  onClick={() => run(() => deleteCommentAction(entry.comment.id))}
                >
                  <Trash2 className="size-3" aria-hidden="true" />
                </button>
              </p>
              <p className="mt-1 whitespace-pre-wrap text-sm">{entry.comment.body}</p>
            </div>
          </li>
        ) : (
          <li
            key={entry.activity.id}
            className="flex items-center gap-2.5 text-xs text-muted-foreground"
          >
            <span
              className={cn('ml-2.5 size-1.5 shrink-0 rounded-full bg-border')}
              aria-hidden="true"
            />
            <span className="min-w-0 truncate">
              <span className="font-medium text-foreground">{nameOf(entry.activity.actorId)}</span>{' '}
              {activitySentence(entry.activity)}
            </span>
            <span className="ml-auto shrink-0">{timeAgo(entry.activity.at)}</span>
          </li>
        ),
      )}
    </ol>
  );
}
