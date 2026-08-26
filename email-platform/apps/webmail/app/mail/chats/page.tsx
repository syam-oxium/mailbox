import { platform, ensureSeeded } from '@app/lib/platform';
import type {
  Attachment,
  Conversation,
  ChatMessage,
  UserConversationState,
  UnreadSummary,
  SidebarSection,
} from '@email-platform/chat';
import { normalizeEmail } from '@email-platform/chat';
import { displayName } from '@app/lib/ui-helpers';
import { buildChatEventInvite } from '@app/lib/chat-event-invites';
import { ChatsView } from './chats-view';
import { getActiveHuddle, type ActiveHuddleView } from './huddle/actions';
import { toAttachmentVM } from './view-models';
import type {
  AttachmentVM,
  ConversationVM,
  MessageVM,
  OrgUserVM,
  SidebarSectionVM,
} from './view-models';

export const dynamic = 'force-dynamic';

/** Most recent top-level messages loaded server-side for the active thread (oldest first). */
const THREAD_LIMIT = 100;

/**
 * Derive the label shown for a conversation. Channels use their given name (no leading '#', the UI
 * adds it); a DM is titled by its OTHER participant (the member that isn't me).
 */
function conversationTitle(conversation: Conversation, me: string): string {
  if (conversation.kind === 'channel') return conversation.name?.trim() || 'channel';
  const other = conversation.memberEmails.find((m) => m.toLowerCase() !== me.toLowerCase());
  return other ? displayName(other) : displayName(me);
}

/** The other participant's email for a DM; '' for a channel. */
function dmPeer(conversation: Conversation, me: string): string {
  if (conversation.kind !== 'dm') return '';
  return conversation.memberEmails.find((m) => m.toLowerCase() !== me.toLowerCase()) ?? me;
}

function toConversationVM(
  conversation: Conversation,
  me: string,
  stateByConv: Map<string, UserConversationState>,
  unreadByConv: Map<string, UnreadSummary>,
): ConversationVM {
  const meNorm = normalizeEmail(me);
  const state = stateByConv.get(conversation.id);
  const summary = unreadByConv.get(conversation.id);
  return {
    id: conversation.id,
    kind: conversation.kind,
    title: conversationTitle(conversation, me),
    visibility: conversation.kind === 'dm' ? 'private' : (conversation.visibility ?? 'public'),
    topic: conversation.topic ?? '',
    description: conversation.description ?? '',
    peerEmail: dmPeer(conversation, me),
    memberEmails: conversation.memberEmails,
    memberCount: conversation.memberEmails.length,
    isMember: conversation.memberEmails.some((m) => normalizeEmail(m) === meNorm),
    createdBy: conversation.createdBy ?? '',
    // Admin = the channel's creator (only a channel with a recorded creator is deletable-for-everyone).
    canDelete:
      conversation.kind === 'channel' &&
      !!conversation.createdBy &&
      normalizeEmail(conversation.createdBy) === meNorm,
    hidden: state?.hidden ?? false,
    starred: state?.starred ?? false,
    muted: state?.muted ?? false,
    notificationPref: state?.notificationPref ?? 'all',
    unread: summary?.unread ?? 0,
    mentions: summary?.mentions ?? 0,
    createdAt: conversation.createdAt,
    // Fold the channel-shared pinned ids + bookmark chips onto the VM (§4.1/§4.3). Bookmark labels
    // fall back to the URL/host server-side so the client always has something to render.
    pinnedMessageIds: conversation.pinnedMessageIds ?? [],
    bookmarks: (conversation.bookmarks ?? []).map((b) => ({
      id: b.id,
      url: b.url,
      label: b.label?.trim() || bookmarkLabelFallback(b.url),
    })),
    // Fold the per-user custom-section membership onto the VM (undefined = default group).
    ...(state?.sectionId ? { sectionId: state.sectionId } : {}),
  };
}

/** A display label for a bookmark with no explicit name: its host, else the raw URL. */
function bookmarkLabelFallback(url: string): string {
  try {
    return new URL(url).host || url;
  } catch {
    return url;
  }
}

/** Aggregate a message's `reactions` map into `{ emoji, count, mine }[]` for the client. */
function toReactions(message: ChatMessage, me: string): MessageVM['reactions'] {
  const meNorm = normalizeEmail(me);
  return Object.entries(message.reactions ?? {})
    .map(([emoji, emails]) => ({
      emoji,
      count: emails.length,
      mine: emails.some((e) => normalizeEmail(e) === meNorm),
    }))
    .filter((r) => r.count > 0);
}

/**
 * Base attachment VM enriched with the parsed invitation when it is a chat event (S9). A non-event
 * attachment is returned unchanged; an event whose `.ics` doesn't parse degrades to the base file card.
 */
async function toAttachmentVMFor(
  messageId: string,
  a: Attachment,
  viewer: string,
): Promise<AttachmentVM> {
  const base = toAttachmentVM(messageId, a);
  if (a.kind !== 'event') return base;
  const calendarInvite = await buildChatEventInvite(a, viewer);
  return calendarInvite ? { ...base, calendarInvite } : base;
}

async function toMessageVM(
  message: ChatMessage,
  me: string,
  pinnedIds: Set<string>,
): Promise<MessageVM> {
  return {
    id: message.id,
    conversationId: message.conversationId,
    senderEmail: message.senderEmail,
    senderName: displayName(message.senderEmail),
    body: message.body,
    // Carry the stored format so a formatted (html) message renders rich after a server refresh —
    // without this the body's HTML fell back to the plain-text path and showed literal <strong> tags.
    format: message.format ?? 'text',
    createdAt: message.createdAt,
    mine: message.senderEmail.toLowerCase() === me.toLowerCase(),
    reactions: toReactions(message, me),
    editedAt: message.editedAt ?? null,
    deletedAt: message.deletedAt ?? null,
    threadParentId: message.threadParentId ?? null,
    replyCount: message.replyCount ?? 0,
    lastReplyAt: message.lastReplyAt ?? null,
    mentions: message.mentions ?? [],
    // Fold the channel-shared pin state (§4.1) + forward attribution (§4.2) onto the row.
    pinned: pinnedIds.has(message.id),
    forwardedFrom: message.forwardedFrom
      ? {
          messageId: message.forwardedFrom.messageId,
          conversationId: message.forwardedFrom.conversationId,
          senderEmail: message.forwardedFrom.senderEmail,
          senderName: displayName(message.forwardedFrom.senderEmail),
        }
      : null,
    // A soft-deleted message shows neither body nor attachments.
    ...(message.deletedAt || !message.attachments?.length
      ? {}
      : {
          attachments: await Promise.all(
            message.attachments.map((a) => toAttachmentVMFor(message.id, a, me)),
          ),
        }),
  };
}

/**
 * Chats shell (server). Loads the signed-in user's visible conversations with per-conversation
 * metadata (kind, visibility, topic, member count, starred/muted/notificationPref via user-state,
 * createdBy, plus the derived unread/mention rollup from `getUnreadSummary`) + the active
 * conversation's top-level messages (mapped to MessageVM incl. aggregated reactions) + the org roster.
 * The ACTIVE conversation is marked read on load (§3.4) so opening a channel clears its badge.
 * `#general` is guaranteed via `ensureDefaultChannels`. `force-dynamic` keeps it per-request; sending
 * /channel management happen via server actions, live delivery via `/api/chats/stream` SSE.
 */
export default async function ChatsPage({
  searchParams,
}: {
  searchParams?: { c?: string; huddle?: string };
}) {
  await ensureSeeded();
  // Guarantee a fresh workspace always has somewhere to talk (idempotent — fixed #general id).
  await platform.chat.ensureDefaultChannels();

  const me = platform.owner;
  const conversations = await platform.chat.listConversations(me);

  // Per-user state → per-conversation starred/muted/notificationPref for this user, keyed by id.
  let stateByConv = new Map<string, UserConversationState>();
  try {
    const states: UserConversationState[] = await platform.chat.listUserStates(me);
    stateByConv = new Map(states.map((s) => [s.conversationId, s]));
  } catch {
    /* user-state store unavailable — treat every conversation as default (unstarred, unmuted, 'all') */
  }

  // Resolve the active conversation up front so we can mark it read BEFORE deriving the unread
  // summary — opening a channel should clear its badge in the very first server render.
  const requested = searchParams?.c;
  const firstChannelId = conversations.find((c) => c.kind === 'channel')?.id;
  const activeId =
    (requested && conversations.some((c) => c.id === requested) ? requested : undefined) ??
    firstChannelId ??
    conversations[0]?.id ??
    null;

  // Mark the ACTIVE conversation read on load so its unread/mention badge clears (§3.4). Best effort
  // — a failure here must not break the page (e.g. user-state store unavailable in demo).
  if (activeId) {
    try {
      await platform.chat.markRead(activeId, me);
    } catch {
      /* read-cursor store unavailable — the badge simply won't clear until the client marks read */
    }
  }

  // Derived unread/mention rollup per conversation (§3.4), keyed by id. Computed AFTER markRead so the
  // active conversation reads as 0 unread. The sidebar renders these as unread bold + mention pills.
  let unreadSummary: UnreadSummary[] = [];
  let unreadByConv = new Map<string, UnreadSummary>();
  try {
    unreadSummary = await platform.chat.getUnreadSummary(me);
    unreadByConv = new Map(unreadSummary.map((s) => [s.conversationId, s]));
  } catch {
    /* unread rollup unavailable — every conversation renders as fully read (0 unread) */
  }

  // The signed-in user's custom sidebar sections (Slack "Create section"), serialized for the client.
  // Best-effort — a store failure simply renders the sidebar with no custom sections.
  let sections: SidebarSectionVM[] = [];
  try {
    const rows: SidebarSection[] = await platform.chat.listSidebarSections(me);
    sections = rows.map((s) => ({
      id: s.id,
      name: s.name,
      collapsed: s.collapsed ?? false,
      order: s.order,
    }));
  } catch {
    /* sidebar-section store unavailable — render the built-in sections only */
  }

  const vms = conversations.map((c) => toConversationVM(c, me, stateByConv, unreadByConv));

  // Default to the first channel (e.g. #general); fall back to the first conversation of any kind.
  const active = (activeId ? vms.find((c) => c.id === activeId) : undefined) ?? null;

  // The active conversation's pinned set (§4.1) marks each row's Pin/Unpin toggle server-side.
  const activePinnedIds = new Set(active?.pinnedMessageIds ?? []);
  const messages: MessageVM[] = active
    ? await Promise.all(
        (await platform.chat.listMessages(active.id, THREAD_LIMIT, { topLevelOnly: true })).map(
          (m) => toMessageVM(m, me, activePinnedIds),
        ),
      )
    : [];

  // Org roster for the DM picker + add-coworkers: everyone but me, from the shared identity store.
  let orgUsers: OrgUserVM[] = [];
  try {
    const users = await platform.identity.service.listUsers();
    orgUsers = users
      .filter((u) => u.email.toLowerCase() !== me.toLowerCase())
      .map((u) => ({ email: u.email, name: u.displayName?.trim() || displayName(u.email) }))
      .sort((a, b) => a.name.localeCompare(b.name));
  } catch {
    /* identity store unavailable (local/demo) — the pickers simply have no one to offer */
  }

  // Seed presence dots on first paint (§3.3): the emails currently online. The SSE route also pushes
  // a snapshot on connect, so this is best-effort and simply avoids a flash of missing dots.
  let onlineSeed: string[] = [];
  try {
    onlineSeed = platform.chat.onlineEmails();
  } catch {
    /* presence store unavailable — dots paint once the SSE snapshot arrives */
  }

  // The live huddle (if any) in the ACTIVE conversation, for the header's "Join huddle · N" badge on
  // load (§5.5). Gated by the same canSee as every huddle action; best-effort so a store miss simply
  // renders the plain "Huddle" (start) button.
  let activeHuddle: ActiveHuddleView | null = null;
  if (active) {
    try {
      const result = await getActiveHuddle(active.id);
      if (result.ok) activeHuddle = result.huddle ?? null;
    } catch {
      /* huddle store unavailable — the header simply offers "Huddle" (start) instead of a badge */
    }
  }

  return (
    <ChatsView
      me={{ email: me, name: displayName(me) }}
      conversations={vms}
      sections={sections}
      activeId={active?.id ?? null}
      messages={messages}
      orgUsers={orgUsers}
      unreadSummary={unreadSummary}
      onlineSeed={onlineSeed}
      activeHuddle={activeHuddle}
      autoJoinHuddle={searchParams?.huddle === '1'}
    />
  );
}
