import { NotFoundError, PermissionDeniedError, ValidationError } from '@email-platform/domain-core';
import {
  canSee,
  dmId,
  isMember,
  isPublic,
  normalizeEmail,
  sanitizeBody,
  sanitizeBookmarkUrl,
  type Attachment,
  type Bookmark,
  type ChannelVisibility,
  type Conversation,
  type ChatMessage,
  type MessageFormat,
  type NotificationPref,
  type UserConversationState,
} from '../domain/conversation';
import {
  normalizeSidebarSection,
  validateSectionName,
  type SidebarSection,
} from '../domain/sidebar-section';
import {
  conversationDeletedEvent,
  conversationUpdatedEvent,
  messageCreatedEvent,
  messageDeletedEvent,
  messageUpdatedEvent,
  presenceEvent,
  reactionUpdatedEvent,
  typingEvent,
  type EnvelopeMeta,
} from '../domain/events';
import type {
  ChatRepo,
  ChatRealtime,
  Clock,
  IdGenerator,
  PresenceStore,
} from '../ports/outbound/repositories';

export interface ChatDeps {
  repo: ChatRepo;
  realtime: ChatRealtime;
  clock: Clock;
  ids: IdGenerator;
  /** Ephemeral presence tracking (§3.1). Optional; `createChat` defaults an in-memory store. */
  presence: PresenceStore;
}

/**
 * Derived (never stored) unread rollup for one conversation the user can see (§3.1/§3.4). `unread`
 * counts messages after the user's read cursor from other senders; `mentions` is the subset that
 * @-mentions the user (or uses the `channel`/`here` sentinels). Muted conversations still report
 * counts — the UI decides whether to raise a badge.
 */
export interface UnreadSummary {
  conversationId: string;
  unread: number;
  mentions: number;
  /** ISO time of the most recent (non-deleted) message in the conversation, if any. */
  lastMessageAt?: string;
}

/** Optional creation knobs for a channel; absent => a legacy-style public channel with no topic. */
export interface CreateChannelOptions {
  visibility?: ChannelVisibility;
  topic?: string;
}

/** Optional per-send knobs. `mentions` is computed by the caller via `parseMentions` (domain pure). */
export interface SendMessageOptions {
  attachments?: Attachment[];
  mentions?: string[];
  /**
   * Body discriminant (§ chat-composer-rich-content-plan D1/D2). Omit (or 'text') for plain text;
   * pass 'html' when `body` is ALREADY-sanitized HTML (the action layer sanitizes at the boundary).
   * Persisted spread-guarded so a text message stores no `format` key and stays legacy-shaped.
   */
  format?: MessageFormat;
}

/** The default workspace channel, seeded lazily so a fresh install always has somewhere to talk. */
const DEFAULT_CHANNEL_ID = 'channel:general';
const DEFAULT_CHANNEL_NAME = 'general';

/**
 * The reserved sender email for SYSTEM lifecycle messages (huddle "🎧 Huddle started" / "Huddle
 * ended …"). It is never a conversation member, so it is posted only through {@link
 * ChatService.sendSystemMessage}, which deliberately does NOT gate on `canSee`.
 */
const SYSTEM_SENDER_EMAIL = 'system';

export class ChatService {
  constructor(private readonly deps: ChatDeps) {}

  /** A fresh envelope id + server timestamp for a realtime event. */
  private eventMeta(): EnvelopeMeta {
    return { id: this.deps.ids.next('evt'), ts: this.deps.clock.now().toISOString() };
  }

  /** Load a conversation or throw NotFound; the single lookup used by every mutating channel op. */
  private async requireConversation(conversationId: string): Promise<Conversation> {
    const conversation = await this.deps.repo.getConversation(conversationId);
    if (!conversation) throw new NotFoundError(`conversation ${conversationId} not found`);
    return conversation;
  }

  /**
   * MVP channel-management authorization (§3.2): the creator OR any current member may mutate the
   * channel (rename/topic/visibility/archive/removeMember). Tightened to createdBy/org-admin later.
   * A legacy channel with no createdBy and an empty member list (e.g. #general) is treated as
   * open to any signed-in user so the workspace default stays editable.
   */
  private assertCanManage(conversation: Conversation, actorEmail: string): void {
    const actor = normalizeEmail(actorEmail);
    if (conversation.createdBy && normalizeEmail(conversation.createdBy) === actor) return;
    if (isMember(conversation, actor)) return;
    if (!conversation.createdBy && conversation.memberEmails.length === 0) return;
    throw new PermissionDeniedError('not allowed to manage this channel');
  }

  // SYS-CHT-001 — channels the user can see + DMs they belong to, newest conversation first.
  async listConversations(userEmail: string): Promise<Conversation[]> {
    const all = await this.deps.repo.listConversations(userEmail);
    return [...all].sort(
      (a, b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id),
    );
  }

  /**
   * SYS-CHT-001 — create a workspace channel. Back-compatible: with no `opts` this behaves exactly
   * like before (public, empty members). `opts.visibility === 'private'` seeds the creator as the
   * sole member so `canSee` gates it immediately. `createdBy` records the (normalized) creator.
   */
  async createChannel(
    name: string,
    creatorEmail: string,
    opts?: CreateChannelOptions,
  ): Promise<Conversation> {
    const trimmed = name?.trim() ?? '';
    if (!trimmed) throw new ValidationError('a channel needs a name');
    const creator = normalizeEmail(creatorEmail);
    if (!creator) throw new ValidationError('a channel needs a creator');
    const visibility: ChannelVisibility = opts?.visibility ?? 'public';
    const channel: Conversation = {
      id: this.deps.ids.next('channel'),
      kind: 'channel',
      name: trimmed,
      // Private channels start with the creator as sole member; public start empty (= workspace).
      memberEmails: visibility === 'private' ? [creator] : [],
      createdAt: this.deps.clock.now().toISOString(),
      visibility,
      createdBy: creator,
      ...(opts?.topic ? { topic: opts.topic.trim() } : {}),
      archivedAt: null,
    };
    await this.deps.repo.saveConversation(channel);
    return channel;
  }

  /**
   * Find-or-create the 1:1 DM between two users. Idempotent: the id is derived from both emails via
   * `dmId`, so repeated calls (in either argument order) resolve to the same conversation.
   */
  async ensureDm(userA: string, userB: string): Promise<Conversation> {
    const a = normalizeEmail(userA);
    const b = normalizeEmail(userB);
    if (!a || !b) throw new ValidationError('a DM needs two participants');
    if (a === b) throw new ValidationError('cannot start a DM with yourself');
    const id = dmId(a, b);
    const existing = await this.deps.repo.getConversation(id);
    if (existing) return existing;
    const dm: Conversation = {
      id,
      kind: 'dm',
      memberEmails: [a, b].sort(),
      createdAt: this.deps.clock.now().toISOString(),
    };
    await this.deps.repo.saveConversation(dm);
    return dm;
  }

  /**
   * Validate a non-empty body, persist the message, publish a `message.created` envelope to the
   * realtime port (so live subscribers receive it), and return the stored ChatMessage. Mentions are
   * computed by the caller via the pure `parseMentions` (keeps the domain free of the roster IO) and
   * passed through `opts.mentions`; attachments ride in `opts.attachments`.
   */
  async sendMessage(
    conversationId: string,
    senderEmail: string,
    body: string,
    opts?: SendMessageOptions,
  ): Promise<ChatMessage> {
    const clean = sanitizeBody(body ?? '');
    // A message needs a body OR at least one attachment (a WhatsApp-style photo/voice-note send has an
    // empty body). `forwardMessage` already allows an empty body; this mirrors that for attachments.
    const hasAttachments = Boolean(opts?.attachments && opts.attachments.length > 0);
    if (!clean && !hasAttachments) {
      throw new ValidationError('a message needs a body or an attachment');
    }
    // Authorize the SENDER: a client supplies the conversationId, and DM ids are guessable
    // (`dm:<a>|<b>`), so without this check any signed-in user could inject a message into a private
    // DM they are not part of. Reads are already gated; gate writes the same way.
    const conversation = await this.requireConversation(conversationId);
    if (!canSee(conversation, senderEmail)) {
      throw new PermissionDeniedError('not a member of this conversation');
    }
    if (conversation.archivedAt) throw new ValidationError('this channel is archived');
    const message: ChatMessage = {
      id: this.deps.ids.next('msg'),
      conversationId,
      senderEmail: normalizeEmail(senderEmail),
      body: clean,
      createdAt: this.deps.clock.now().toISOString(),
      // Spread-guarded so a plain-text send stores no `format` key and stays legacy-shaped.
      ...(opts?.format === 'html' ? { format: 'html' as const } : {}),
      ...(opts?.mentions && opts.mentions.length > 0 ? { mentions: opts.mentions } : {}),
      ...(opts?.attachments && opts.attachments.length > 0
        ? { attachments: opts.attachments }
        : {}),
    };
    await this.deps.repo.saveMessage(message);
    this.deps.realtime.publish(messageCreatedEvent(this.eventMeta(), message));
    return message;
  }

  /**
   * Post a SYSTEM lifecycle message into a conversation as the trusted internal `system` sender —
   * the huddle "🎧 Huddle started" / "Huddle ended …" records (huddle plan §5.1). Unlike {@link
   * sendMessage} this does NOT gate on `canSee`: `system` is never a conversation member, yet these
   * messages are the legitimate side effect of an ALREADY-authorized action — the huddle whose
   * `conversationId` was `canSee`-checked for the real user when the ticket was minted. Without this
   * bypass a huddle in a DM or a private channel could never post its lifecycle messages, and because
   * `startOrJoin` AWAITS the "started" post, the whole huddle would fail to start there (only public
   * channels, visible to everyone, worked). The SOLE caller is the internal huddle→chat bridge route,
   * itself authenticated by the shared `HUDDLE_CHAT_BRIDGE_SECRET`, so this never widens a
   * client-reachable surface. Validates the body and that the conversation exists; the archived check
   * is intentionally skipped so a channel archived mid-call can still record "Huddle ended".
   */
  async sendSystemMessage(conversationId: string, body: string): Promise<ChatMessage> {
    const clean = sanitizeBody(body ?? '');
    if (!clean) throw new ValidationError('a system message needs a body');
    const conversation = await this.requireConversation(conversationId);
    const message: ChatMessage = {
      id: this.deps.ids.next('msg'),
      conversationId: conversation.id,
      senderEmail: SYSTEM_SENDER_EMAIL,
      body: clean,
      createdAt: this.deps.clock.now().toISOString(),
    };
    await this.deps.repo.saveMessage(message);
    this.deps.realtime.publish(messageCreatedEvent(this.eventMeta(), message));
    return message;
  }

  // SYS-CHT-001 — a conversation's history, oldest first (limit keeps the most recent N).
  async listMessages(
    conversationId: string,
    limit?: number,
    opts?: { topLevelOnly?: boolean },
  ): Promise<ChatMessage[]> {
    return this.deps.repo.listMessages(conversationId, limit, opts);
  }

  async getConversation(id: string): Promise<Conversation | null> {
    return this.deps.repo.getConversation(id);
  }

  /**
   * Read a single message for a viewer, gated by `canSee` on its conversation. Returns `null` when the
   * message is missing OR the viewer cannot see its conversation — never leaking existence. This is the
   * authorization seam the attachment serve route uses: it resolves a blob key ONLY from a message the
   * viewer is allowed to read, so a member can never name a blob outside their conversations. The repo
   * returns an already-normalized message (kind defaults filled), so callers get render-ready metadata.
   */
  async getMessageForViewer(messageId: string, viewerEmail: string): Promise<ChatMessage | null> {
    const message = await this.deps.repo.getMessage(messageId);
    if (!message) return null;
    const conversation = await this.deps.repo.getConversation(message.conversationId);
    if (!conversation || !canSee(conversation, viewerEmail)) return null;
    return message;
  }

  /** Subscribe to live event envelopes; returns an unsubscribe function. Delegates to the port. */
  subscribe(listener: (event: import('../domain/events').ChatEventEnvelope) => void): () => void {
    return this.deps.realtime.subscribe(listener);
  }

  // ── Reactions ──────────────────────────────────────────────────────────────────────────────

  /** Toggle-on a reaction: add `userEmail` to `emoji`'s set (idempotent), publish reaction.updated. */
  async addReaction(
    conversationId: string,
    messageId: string,
    emoji: string,
    userEmail: string,
  ): Promise<ChatMessage> {
    return this.toggleReaction(conversationId, messageId, emoji, userEmail, true);
  }

  /** Toggle-off a reaction: remove `userEmail` from `emoji`'s set, publish reaction.updated. */
  async removeReaction(
    conversationId: string,
    messageId: string,
    emoji: string,
    userEmail: string,
  ): Promise<ChatMessage> {
    return this.toggleReaction(conversationId, messageId, emoji, userEmail, false);
  }

  private async toggleReaction(
    conversationId: string,
    messageId: string,
    emoji: string,
    userEmail: string,
    on: boolean,
  ): Promise<ChatMessage> {
    const clean = emoji?.trim() ?? '';
    if (!clean) throw new ValidationError('a reaction needs an emoji');
    const conversation = await this.requireConversation(conversationId);
    const me = normalizeEmail(userEmail);
    if (!canSee(conversation, me)) {
      throw new PermissionDeniedError('not a member of this conversation');
    }
    const message = await this.deps.repo.getMessage(messageId);
    if (!message || message.conversationId !== conversationId) {
      throw new NotFoundError(`message ${messageId} not found`);
    }
    const current = message.reactions ?? {};
    const existing = current[clean] ?? [];
    const withoutMe = existing.filter((e) => e !== me);
    const nextForEmoji = on ? [...withoutMe, me] : withoutMe;
    // Immutable rebuild: drop the emoji key entirely when its set becomes empty.
    const nextReactions: Record<string, string[]> = {};
    for (const [key, emails] of Object.entries(current)) {
      if (key !== clean && emails.length > 0) nextReactions[key] = emails;
    }
    if (nextForEmoji.length > 0) nextReactions[clean] = nextForEmoji;
    const updated: ChatMessage = { ...message, reactions: nextReactions };
    await this.deps.repo.saveMessage(updated);
    this.deps.realtime.publish(reactionUpdatedEvent(this.eventMeta(), updated));
    return updated;
  }

  // ── Channel management ───────────────────────────────────────────────────────────────────────

  private async updateChannel(
    conversationId: string,
    actorEmail: string,
    patch: (c: Conversation) => Conversation,
  ): Promise<Conversation> {
    const conversation = await this.requireConversation(conversationId);
    if (conversation.kind !== 'channel') {
      throw new ValidationError('only channels can be managed');
    }
    this.assertCanManage(conversation, actorEmail);
    const updated = patch(conversation);
    await this.deps.repo.saveConversation(updated);
    this.deps.realtime.publish(conversationUpdatedEvent(this.eventMeta(), updated));
    return updated;
  }

  async setTopic(conversationId: string, topic: string, actorEmail: string): Promise<Conversation> {
    return this.updateChannel(conversationId, actorEmail, (c) => ({
      ...c,
      topic: topic?.trim() ?? '',
    }));
  }

  async setDescription(
    conversationId: string,
    description: string,
    actorEmail: string,
  ): Promise<Conversation> {
    return this.updateChannel(conversationId, actorEmail, (c) => ({
      ...c,
      description: description?.trim() ?? '',
    }));
  }

  async renameChannel(
    conversationId: string,
    name: string,
    actorEmail: string,
  ): Promise<Conversation> {
    const trimmed = name?.trim() ?? '';
    if (!trimmed) throw new ValidationError('a channel needs a name');
    return this.updateChannel(conversationId, actorEmail, (c) => ({ ...c, name: trimmed }));
  }

  /**
   * Change a channel's visibility. Public→private SNAPSHOTS the current viewers into `memberEmails`
   * so nobody who could see it silently loses access: for a public channel every workspace user is a
   * viewer, so we union the roster (supplied by the caller) with existing members. When no roster is
   * supplied we fall back to the existing members plus the actor. Private→public leaves members as
   * join-tracking (they stay listed but the channel is now visible to all).
   */
  async setVisibility(
    conversationId: string,
    visibility: ChannelVisibility,
    actorEmail: string,
    rosterEmails?: string[],
  ): Promise<Conversation> {
    return this.updateChannel(conversationId, actorEmail, (c) => {
      if (visibility === 'private' && isPublic(c)) {
        const snapshot = new Set<string>(c.memberEmails.map(normalizeEmail));
        snapshot.add(normalizeEmail(actorEmail));
        for (const e of rosterEmails ?? []) snapshot.add(normalizeEmail(e));
        return { ...c, visibility, memberEmails: [...snapshot].sort() };
      }
      return { ...c, visibility };
    });
  }

  async archiveChannel(conversationId: string, actorEmail: string): Promise<Conversation> {
    return this.updateChannel(conversationId, actorEmail, (c) => ({
      ...c,
      archivedAt: this.deps.clock.now().toISOString(),
    }));
  }

  async unarchiveChannel(conversationId: string, actorEmail: string): Promise<Conversation> {
    return this.updateChannel(conversationId, actorEmail, (c) => ({ ...c, archivedAt: null }));
  }

  /**
   * Delete authorization is STRICTER than manage: only the channel's admin — its creator (`createdBy`)
   * — may hard-delete it (destructive for everyone). A legacy channel with no recorded creator (e.g.
   * the #general seed) has no admin and cannot be deleted, so the workspace default is never nuked.
   */
  private assertCanDelete(conversation: Conversation, actorEmail: string): void {
    const actor = normalizeEmail(actorEmail);
    if (conversation.createdBy && normalizeEmail(conversation.createdBy) === actor) return;
    throw new PermissionDeniedError('only the channel admin can delete this channel');
  }

  /**
   * Admin "Delete channel": hard-delete a CHANNEL and everything scoped to it (messages + every user's
   * state) for EVERYONE. Only the creator may do it. Publishes `conversation.deleted` (recipients
   * snapshotted from the conversation BEFORE deletion, since it can't be looked up afterward) so every
   * member's sidebar drops it live. DMs are not admin-deletable — a DM has no admin; use hide instead.
   */
  async deleteChannel(conversationId: string, actorEmail: string): Promise<void> {
    const conversation = await this.requireConversation(conversationId);
    if (conversation.kind !== 'channel') {
      throw new ValidationError('only channels can be deleted');
    }
    this.assertCanDelete(conversation, actorEmail);
    const event = conversationDeletedEvent(this.eventMeta(), conversation, isPublic(conversation));
    await this.deps.repo.deleteConversation(conversationId);
    this.deps.realtime.publish(event);
  }

  // ── Membership ───────────────────────────────────────────────────────────────────────────────

  /** Join a PUBLIC channel; idempotent. Denied for private channels and DMs. */
  async joinChannel(conversationId: string, userEmail: string): Promise<Conversation> {
    const conversation = await this.requireConversation(conversationId);
    if (conversation.kind !== 'channel' || !isPublic(conversation)) {
      throw new PermissionDeniedError('can only join a public channel');
    }
    const me = normalizeEmail(userEmail);
    if (isMember(conversation, me)) return conversation; // idempotent
    const updated: Conversation = {
      ...conversation,
      memberEmails: [...conversation.memberEmails, me].sort(),
    };
    await this.deps.repo.saveConversation(updated);
    this.deps.realtime.publish(conversationUpdatedEvent(this.eventMeta(), updated));
    return updated;
  }

  /** Add coworkers to a channel (Slack default: any member may add). Idempotent per email. */
  async addMembers(
    conversationId: string,
    emails: string[],
    actorEmail: string,
  ): Promise<Conversation> {
    return this.updateChannel(conversationId, actorEmail, (c) => {
      const next = new Set(c.memberEmails.map(normalizeEmail));
      for (const e of emails) {
        const n = normalizeEmail(e);
        if (n) next.add(n);
      }
      return { ...c, memberEmails: [...next].sort() };
    });
  }

  async removeMember(
    conversationId: string,
    email: string,
    actorEmail: string,
  ): Promise<Conversation> {
    const target = normalizeEmail(email);
    return this.updateChannel(conversationId, actorEmail, (c) => ({
      ...c,
      memberEmails: c.memberEmails.filter((m) => normalizeEmail(m) !== target),
    }));
  }

  /** Leave a channel: remove self from members. Any member may leave (no manage check). Idempotent. */
  async leaveChannel(conversationId: string, userEmail: string): Promise<Conversation> {
    const conversation = await this.requireConversation(conversationId);
    if (conversation.kind !== 'channel') throw new ValidationError('can only leave a channel');
    const me = normalizeEmail(userEmail);
    if (!isMember(conversation, me)) return conversation; // idempotent
    const updated: Conversation = {
      ...conversation,
      memberEmails: conversation.memberEmails.filter((m) => normalizeEmail(m) !== me),
    };
    await this.deps.repo.saveConversation(updated);
    this.deps.realtime.publish(conversationUpdatedEvent(this.eventMeta(), updated));
    return updated;
  }

  // ── Starring / mute / notification prefs (per-user state) ─────────────────────────────────────

  private async patchUserState(
    conversationId: string,
    userEmail: string,
    patch: Partial<UserConversationState>,
  ): Promise<UserConversationState> {
    const me = normalizeEmail(userEmail);
    const existing = await this.deps.repo.getUserState(me, conversationId);
    const next: UserConversationState = {
      ...(existing ?? { userEmail: me, conversationId }),
      ...patch,
      userEmail: me,
      conversationId,
    };
    await this.deps.repo.saveUserState(next);
    return next;
  }

  async setStarred(
    conversationId: string,
    userEmail: string,
    starred: boolean,
  ): Promise<UserConversationState> {
    return this.patchUserState(conversationId, userEmail, { starred });
  }

  async setMuted(
    conversationId: string,
    userEmail: string,
    muted: boolean,
  ): Promise<UserConversationState> {
    return this.patchUserState(conversationId, userEmail, { muted });
  }

  async setNotificationPref(
    conversationId: string,
    userEmail: string,
    pref: NotificationPref,
  ): Promise<UserConversationState> {
    return this.patchUserState(conversationId, userEmail, { notificationPref: pref });
  }

  /**
   * "Delete chat for me": per-user hide (channels AND DMs). Only affects THIS user's sidebar — the
   * conversation and its messages are untouched for everyone else. Gated by `canSee` so you can't
   * poke state onto a conversation you can't access. A hidden conversation resurfaces on unread
   * activity (the sidebar re-shows it) so a message is never silently lost.
   */
  async setHidden(
    conversationId: string,
    userEmail: string,
    hidden: boolean,
  ): Promise<UserConversationState> {
    const conversation = await this.requireConversation(conversationId);
    if (!canSee(conversation, userEmail)) {
      throw new PermissionDeniedError('not allowed to view this conversation');
    }
    return this.patchUserState(conversationId, userEmail, { hidden });
  }

  async getUserState(
    conversationId: string,
    userEmail: string,
  ): Promise<UserConversationState | null> {
    return this.deps.repo.getUserState(normalizeEmail(userEmail), conversationId);
  }

  async listUserStates(userEmail: string): Promise<UserConversationState[]> {
    return this.deps.repo.listUserStates(normalizeEmail(userEmail));
  }

  // ── Custom sidebar sections (per-user, Slack "Create section") ────────────────────────────────

  /** The user's custom sections, normalized and sorted by `order` (ascending), then id (stable). */
  async listSidebarSections(userEmail: string): Promise<SidebarSection[]> {
    const me = normalizeEmail(userEmail);
    const sections = await this.deps.repo.listSidebarSections(me);
    return sections
      .map(normalizeSidebarSection)
      .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
  }

  /**
   * Create a custom section for the user. Validates/trims the name (non-empty, capped) and appends it
   * after the current sections (`order = max + 1`). The id is injected via `deps.ids` so the domain
   * stays pure. Persists the whole per-user list immutably and returns the new section.
   */
  async createSidebarSection(userEmail: string, name: string): Promise<SidebarSection> {
    const me = normalizeEmail(userEmail);
    const clean = validateSectionName(name);
    if (!clean) throw new ValidationError('a section needs a name');
    const existing = await this.deps.repo.listSidebarSections(me);
    const nextOrder = existing.reduce((max, s) => Math.max(max, s.order), -1) + 1;
    const section: SidebarSection = {
      id: this.deps.ids.next('section'),
      userEmail: me,
      name: clean,
      order: nextOrder,
      collapsed: false,
    };
    await this.deps.repo.saveSidebarSections(me, [...existing, section]);
    return section;
  }

  /** Rename an existing section (validates the new name). Throws NotFound if the section is unknown. */
  async renameSidebarSection(
    userEmail: string,
    sectionId: string,
    name: string,
  ): Promise<SidebarSection> {
    const clean = validateSectionName(name);
    if (!clean) throw new ValidationError('a section needs a name');
    return this.patchSidebarSection(userEmail, sectionId, (s) => ({ ...s, name: clean }));
  }

  /**
   * Delete a section and move every conversation filed under it (for this user) back to its default
   * group — clearing `sectionId` on each affected UserConversationState row so a dangling reference can
   * never orphan a conversation out of the sidebar. Idempotent: a no-op when the section is unknown.
   */
  async deleteSidebarSection(userEmail: string, sectionId: string): Promise<void> {
    const me = normalizeEmail(userEmail);
    const existing = await this.deps.repo.listSidebarSections(me);
    const next = existing.filter((s) => s.id !== sectionId);
    if (next.length === existing.length) return; // nothing to delete
    await this.deps.repo.saveSidebarSections(me, next);
    // Sweep the user's per-conversation state: any row pointing at the deleted section is cleared.
    const states = await this.deps.repo.listUserStates(me);
    for (const state of states) {
      if (state.sectionId === sectionId) {
        await this.deps.repo.saveUserState({ ...state, sectionId: null });
      }
    }
  }

  /**
   * File a conversation under a custom section for the user (upsert its `sectionId`). `null` moves it
   * back to the default group. A non-null `sectionId` MUST reference one of the user's own sections,
   * else a ValidationError is thrown (we never create a dangling membership).
   */
  async moveConversationToSection(
    userEmail: string,
    conversationId: string,
    sectionId: string | null,
  ): Promise<void> {
    const me = normalizeEmail(userEmail);
    if (sectionId) {
      const sections = await this.deps.repo.listSidebarSections(me);
      if (!sections.some((s) => s.id === sectionId)) {
        throw new ValidationError('section not found');
      }
    }
    await this.patchUserState(conversationId, me, { sectionId });
  }

  /** Set a section's collapsed flag (persisted). Throws NotFound if the section is unknown. */
  async setSidebarSectionCollapsed(
    userEmail: string,
    sectionId: string,
    collapsed: boolean,
  ): Promise<SidebarSection> {
    return this.patchSidebarSection(userEmail, sectionId, (s) => ({ ...s, collapsed }));
  }

  /** Immutably patch a single section in the user's list, persist the whole list, return the patched one. */
  private async patchSidebarSection(
    userEmail: string,
    sectionId: string,
    patch: (s: SidebarSection) => SidebarSection,
  ): Promise<SidebarSection> {
    const me = normalizeEmail(userEmail);
    const existing = await this.deps.repo.listSidebarSections(me);
    const target = existing.find((s) => s.id === sectionId);
    if (!target) throw new NotFoundError(`section ${sectionId} not found`);
    const updated = normalizeSidebarSection(patch(target));
    const next = existing.map((s) => (s.id === sectionId ? updated : s));
    await this.deps.repo.saveSidebarSections(me, next);
    return updated;
  }

  // ── Read state / mentions (unread is DERIVED, never stored) ───────────────────────────────────

  /**
   * Advance the read cursor to "now" for `userEmail` in `conversationId`, optionally recording the
   * last-read message id (a tiebreaker for same-timestamp messages). Idempotent — re-marking just
   * moves the cursor forward to the current instant. The sender must be able to see the conversation.
   */
  async markRead(
    conversationId: string,
    userEmail: string,
    upToMessageId?: string,
  ): Promise<UserConversationState> {
    const conversation = await this.requireConversation(conversationId);
    if (!canSee(conversation, userEmail)) {
      throw new PermissionDeniedError('not a member of this conversation');
    }
    const now = this.deps.clock.now().toISOString();
    return this.patchUserState(conversationId, userEmail, {
      lastReadAt: now,
      ...(upToMessageId ? { lastReadMessageId: upToMessageId } : {}),
    });
  }

  /**
   * Mark a conversation unread FROM a given message: set the read cursor to just BEFORE that message's
   * timestamp so it (and everything after it) counts as unread again. The referenced message must
   * exist in the conversation and the actor must be able to see it.
   */
  async markUnread(
    conversationId: string,
    userEmail: string,
    fromMessageId: string,
  ): Promise<UserConversationState> {
    const conversation = await this.requireConversation(conversationId);
    if (!canSee(conversation, userEmail)) {
      throw new PermissionDeniedError('not a member of this conversation');
    }
    const message = await this.deps.repo.getMessage(fromMessageId);
    if (!message || message.conversationId !== conversationId) {
      throw new NotFoundError(`message ${fromMessageId} not found`);
    }
    // Set the cursor 1ms before the target so `createdAt > lastReadAt` holds for it and later ones.
    const justBefore = new Date(new Date(message.createdAt).getTime() - 1).toISOString();
    return this.patchUserState(conversationId, userEmail, {
      lastReadAt: justBefore,
      lastReadMessageId: undefined,
    });
  }

  /**
   * Derived unread/mention rollup across every conversation the user can see (§3.4). For each, unread
   * = messages (top-level or reply) created after the user's `lastReadAt`, from another sender, not
   * soft-deleted; mentions = the subset that names the user or uses the `channel`/`here` sentinels.
   * Muted conversations are still counted (the UI decides the badge). Nothing here is persisted.
   */
  async getUnreadSummary(userEmail: string): Promise<UnreadSummary[]> {
    const me = normalizeEmail(userEmail);
    const conversations = await this.deps.repo.listConversations(me);
    const summaries: UnreadSummary[] = [];
    for (const conversation of conversations) {
      const state = await this.deps.repo.getUserState(me, conversation.id);
      const lastReadAt = state?.lastReadAt;
      const messages = await this.deps.repo.listMessages(conversation.id);
      let unread = 0;
      let mentions = 0;
      let lastMessageAt: string | undefined;
      for (const message of messages) {
        if (message.deletedAt) continue;
        if (!lastMessageAt || message.createdAt > lastMessageAt) {
          lastMessageAt = message.createdAt;
        }
        if (normalizeEmail(message.senderEmail) === me) continue;
        if (lastReadAt && message.createdAt <= lastReadAt) continue;
        unread += 1;
        if (this.isMentioned(message.mentions, me)) mentions += 1;
      }
      summaries.push({
        conversationId: conversation.id,
        unread,
        mentions,
        ...(lastMessageAt ? { lastMessageAt } : {}),
      });
    }
    return summaries;
  }

  /** Whether `me` is targeted by a message's mentions: a direct @mention or a `channel`/`here` sentinel. */
  private isMentioned(mentions: string[] | undefined, me: string): boolean {
    if (!mentions || mentions.length === 0) return false;
    return mentions.some((m) => m === me || m === 'channel' || m === 'here');
  }

  // ── Presence / typing (EPHEMERAL — published, never persisted) ────────────────────────────────

  /**
   * Publish a typing signal for `userEmail` in `conversationId`. Authorizes via `canSee` (a stranger
   * cannot leak typing into a DM/private channel they are not in) and publishes a `typing` envelope
   * scoped to the conversation so delivery is filtered exactly like a message. Nothing is persisted.
   */
  async setTyping(conversationId: string, userEmail: string, isTyping: boolean): Promise<void> {
    const conversation = await this.requireConversation(conversationId);
    const me = normalizeEmail(userEmail);
    if (!canSee(conversation, me)) {
      throw new PermissionDeniedError('not a member of this conversation');
    }
    this.deps.realtime.publish(typingEvent(this.eventMeta(), conversationId, me, isTyping));
  }

  /**
   * Record a presence heartbeat for `userEmail` and, if this transitions them from offline→online,
   * publish a `presence` envelope so others learn they came online. Ephemeral: only the in-memory
   * `PresenceStore` is touched — nothing is persisted. TTL expiry (offline) is inferred by clients
   * from the absence of heartbeats; a dedicated sweep can publish `online:false` later if needed.
   */
  async heartbeat(userEmail: string): Promise<void> {
    const me = normalizeEmail(userEmail);
    const wasOnline = this.deps.presence.isOnline(me);
    this.deps.presence.heartbeat(me);
    if (!wasOnline) {
      this.deps.realtime.publish(presenceEvent(this.eventMeta(), me, true));
    }
  }

  /** Whether `userEmail` is currently online (heartbeat within the presence TTL). */
  isOnline(userEmail: string): boolean {
    return this.deps.presence.isOnline(normalizeEmail(userEmail));
  }

  /** The emails currently online (heartbeat within the presence TTL). */
  onlineEmails(): string[] {
    return this.deps.presence.onlineEmails();
  }

  // ── Threads ──────────────────────────────────────────────────────────────────────────────────

  /**
   * Post a reply under `parentId`. Creates a message with `threadParentId` set, then transactionally
   * bumps the parent's `replyCount`/`lastReplyAt` via an immutable copy (read parent → write new
   * copy). Publishes a `message.created` envelope for the reply. Sender must be able to see the conv.
   */
  async replyInThread(
    parentId: string,
    senderEmail: string,
    body: string,
    opts?: { format?: MessageFormat },
  ): Promise<ChatMessage> {
    const clean = sanitizeBody(body ?? '');
    if (!clean) throw new ValidationError('a reply needs a body');
    const parent = await this.deps.repo.getMessage(parentId);
    if (!parent) throw new NotFoundError(`message ${parentId} not found`);
    // Refuse replying under a soft-deleted parent — bumping it would re-persist the read-blanked body
    // and clobber the retained-for-audit original.
    if (parent.deletedAt) throw new ValidationError('cannot reply to a deleted message');
    const conversation = await this.requireConversation(parent.conversationId);
    if (!canSee(conversation, senderEmail)) {
      throw new PermissionDeniedError('not a member of this conversation');
    }
    if (conversation.archivedAt) throw new ValidationError('this channel is archived');
    const now = this.deps.clock.now().toISOString();
    const reply: ChatMessage = {
      id: this.deps.ids.next('msg'),
      conversationId: parent.conversationId,
      senderEmail: normalizeEmail(senderEmail),
      body: clean,
      createdAt: now,
      ...(opts?.format === 'html' ? { format: 'html' as const } : {}),
      threadParentId: parentId,
    };
    await this.deps.repo.saveMessage(reply);
    const bumpedParent: ChatMessage = {
      ...parent,
      replyCount: (parent.replyCount ?? 0) + 1,
      lastReplyAt: now,
    };
    await this.deps.repo.saveMessage(bumpedParent);
    this.deps.realtime.publish(messageCreatedEvent(this.eventMeta(), reply));
    return reply;
  }

  /** Replies under a parent message, oldest first (limit keeps the most recent N). */
  async listThread(parentId: string, limit?: number): Promise<ChatMessage[]> {
    return this.deps.repo.listThread(parentId, limit);
  }

  // ── Edit / delete ──────────────────────────────────────────────────────────────────────────

  /** Edit a message body. Author only. Sets `editedAt`, publishes message.updated. */
  async editMessage(
    messageId: string,
    senderEmail: string,
    body: string,
    opts?: { format?: MessageFormat },
  ): Promise<ChatMessage> {
    const clean = sanitizeBody(body ?? '');
    if (!clean) throw new ValidationError('a message needs a body');
    const message = await this.deps.repo.getMessage(messageId);
    if (!message) throw new NotFoundError(`message ${messageId} not found`);
    if (normalizeEmail(message.senderEmail) !== normalizeEmail(senderEmail)) {
      throw new PermissionDeniedError('only the author can edit this message');
    }
    const updated: ChatMessage = {
      ...message,
      body: clean,
      // An edit may change the format (e.g. plain → formatted). Spread-guarded: a text edit clears
      // any prior 'html' flag back to the legacy shape.
      ...(opts?.format === 'html' ? { format: 'html' as const } : { format: undefined }),
      editedAt: this.deps.clock.now().toISOString(),
    };
    await this.deps.repo.saveMessage(updated);
    this.deps.realtime.publish(messageUpdatedEvent(this.eventMeta(), updated));
    return updated;
  }

  /**
   * Soft-delete a message: set `deletedAt` (the repo blanks the body on read but keeps the row for
   * audit) and publish message.deleted. Author may delete their own; deleting someone else's is an
   * admin action — TODO: gate on an org/channel admin role once identity exposes it.
   */
  async deleteMessage(messageId: string, actorEmail: string): Promise<ChatMessage> {
    const message = await this.deps.repo.getMessage(messageId);
    if (!message) throw new NotFoundError(`message ${messageId} not found`);
    const isAuthor = normalizeEmail(message.senderEmail) === normalizeEmail(actorEmail);
    if (!isAuthor) {
      // TODO(admin): allow channel/org admins to delete others' messages once roles exist.
      throw new PermissionDeniedError('only the author can delete this message');
    }
    const deleted: ChatMessage = {
      ...message,
      deletedAt: this.deps.clock.now().toISOString(),
    };
    await this.deps.repo.saveMessage(deleted);
    // Read back through the repo so the published copy has the body blanked (normalizeMessage).
    const forDelivery = (await this.deps.repo.getMessage(messageId)) ?? deleted;
    this.deps.realtime.publish(messageDeletedEvent(this.eventMeta(), forDelivery));
    return forDelivery;
  }

  // ── Pins (conversation-shared) ────────────────────────────────────────────────────────────────

  /**
   * Immutably patch a conversation's SHARED state (pins/bookmarks) and publish conversation.updated.
   * Unlike `updateChannel`, this authorizes with `canSee` (any member) instead of `assertCanManage`
   * and does NOT reject DMs — the pinned panel and the bookmarks bar both appear on DMs, whose two
   * members are exactly the people who may mutate this shared state.
   */
  private async updateSharedConversation(
    conversationId: string,
    actorEmail: string,
    patch: (c: Conversation) => Conversation,
  ): Promise<Conversation> {
    const conversation = await this.requireConversation(conversationId);
    if (!canSee(conversation, actorEmail)) {
      throw new PermissionDeniedError('not a member of this conversation');
    }
    const updated = patch(conversation);
    await this.deps.repo.saveConversation(updated);
    this.deps.realtime.publish(conversationUpdatedEvent(this.eventMeta(), updated));
    return updated;
  }

  /**
   * Pin a message to its conversation (§4.1). Channel-shared: the id is appended to the conversation's
   * `pinnedMessageIds` (deduped), so a second client's header count updates via the published
   * conversation.updated. Any member (`canSee`) may pin — not author-only. Refuses a deleted message.
   */
  async pinMessage(
    conversationId: string,
    messageId: string,
    actorEmail: string,
  ): Promise<Conversation> {
    const message = await this.deps.repo.getMessage(messageId);
    if (!message || message.conversationId !== conversationId) {
      throw new NotFoundError(`message ${messageId} not found`);
    }
    if (message.deletedAt) throw new ValidationError('cannot pin a deleted message');
    return this.updateSharedConversation(conversationId, actorEmail, (c) => {
      const current = c.pinnedMessageIds ?? [];
      if (current.includes(messageId)) return c; // idempotent — already pinned
      return { ...c, pinnedMessageIds: [...current, messageId] };
    });
  }

  /** Unpin a message from its conversation (§4.1). Idempotent; any member may unpin. */
  async unpinMessage(
    conversationId: string,
    messageId: string,
    actorEmail: string,
  ): Promise<Conversation> {
    return this.updateSharedConversation(conversationId, actorEmail, (c) => {
      const current = c.pinnedMessageIds ?? [];
      if (!current.includes(messageId)) return c; // idempotent — not pinned
      return { ...c, pinnedMessageIds: current.filter((id) => id !== messageId) };
    });
  }

  /**
   * The pinned messages of a conversation (§4.1), oldest first, with any that no longer resolve (e.g.
   * hard-removed) skipped. Deleted messages are excluded so the panel never lists a tombstone.
   */
  async listPinnedMessages(conversationId: string): Promise<ChatMessage[]> {
    const conversation = await this.requireConversation(conversationId);
    const ids = conversation.pinnedMessageIds ?? [];
    const out: ChatMessage[] = [];
    for (const id of ids) {
      const message = await this.deps.repo.getMessage(id);
      if (message && message.conversationId === conversationId && !message.deletedAt) {
        out.push(message);
      }
    }
    return out.sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
  }

  // ── Forwarding ────────────────────────────────────────────────────────────────────────────────

  /**
   * Forward a message into another conversation (§4.2). Mirrors `sendMessage` but: (1) reads the source
   * and requires the forwarder to `canSee` the SOURCE conversation (can't reshare out of a DM/private
   * channel they aren't in — the same guessable-id risk `sendMessage` guards); (2) authorizes the
   * DESTINATION with `canSee` and rejects an archived one; (3) allows an EMPTY body — the forwarded
   * card is the payload, so the optional `note` may be blank. Publishes message.created to the
   * destination. Refuses forwarding a deleted message.
   */
  async forwardMessage(
    messageId: string,
    targetConversationId: string,
    actorEmail: string,
    note?: string,
  ): Promise<ChatMessage> {
    const source = await this.deps.repo.getMessage(messageId);
    if (!source) throw new NotFoundError(`message ${messageId} not found`);
    if (source.deletedAt) throw new ValidationError('cannot forward a deleted message');
    const sourceConversation = await this.requireConversation(source.conversationId);
    if (!canSee(sourceConversation, actorEmail)) {
      throw new PermissionDeniedError('not a member of the source conversation');
    }
    const target = await this.requireConversation(targetConversationId);
    if (!canSee(target, actorEmail)) {
      throw new PermissionDeniedError('not a member of the destination conversation');
    }
    if (target.archivedAt) throw new ValidationError('this channel is archived');
    const forwarded: ChatMessage = {
      id: this.deps.ids.next('msg'),
      conversationId: targetConversationId,
      senderEmail: normalizeEmail(actorEmail),
      // Empty body is valid for a forward (the card is the payload); no ValidationError here.
      body: sanitizeBody(note ?? ''),
      createdAt: this.deps.clock.now().toISOString(),
      forwardedFrom: {
        // Snapshot the IMMEDIATE source (render one level; do not deep-chain re-forwards).
        messageId: source.id,
        conversationId: source.conversationId,
        senderEmail: normalizeEmail(source.senderEmail),
      },
    };
    await this.deps.repo.saveMessage(forwarded);
    this.deps.realtime.publish(messageCreatedEvent(this.eventMeta(), forwarded));
    return forwarded;
  }

  // ── Bookmarks (conversation-shared) ───────────────────────────────────────────────────────────

  /**
   * Add a bookmark chip to a conversation (§4.3). Validates a non-empty label and a usable URL
   * (`sanitizeBookmarkUrl`); the dangerous-scheme guard is applied by the caller (action layer) via
   * the UI `isSafeLinkUrl`, which the domain does not depend on. Rejects an archived channel. Any
   * member may add. Publishes conversation.updated so other members' bars refresh live.
   */
  async addBookmark(
    conversationId: string,
    label: string,
    url: string,
    actorEmail: string,
  ): Promise<Conversation> {
    const cleanLabel = (label ?? '').trim();
    if (!cleanLabel) throw new ValidationError('a bookmark needs a label');
    const cleanUrl = sanitizeBookmarkUrl(url);
    if (!cleanUrl) throw new ValidationError('a bookmark needs a url');
    const conversation = await this.requireConversation(conversationId);
    if (conversation.archivedAt) throw new ValidationError('this channel is archived');
    const bookmark: Bookmark = {
      id: this.deps.ids.next('bookmark'),
      url: cleanUrl,
      label: cleanLabel,
    };
    return this.updateSharedConversation(conversationId, actorEmail, (c) => ({
      ...c,
      bookmarks: [...(c.bookmarks ?? []), bookmark],
    }));
  }

  /** Remove a bookmark by id (§4.3). Idempotent no-op on an unknown id; any member may remove. */
  async removeBookmark(
    conversationId: string,
    bookmarkId: string,
    actorEmail: string,
  ): Promise<Conversation> {
    return this.updateSharedConversation(conversationId, actorEmail, (c) => ({
      ...c,
      bookmarks: (c.bookmarks ?? []).filter((b) => b.id !== bookmarkId),
    }));
  }

  /** The conversation's bookmark chips (§4.3), in insertion order. */
  async listBookmarks(conversationId: string): Promise<Bookmark[]> {
    const conversation = await this.requireConversation(conversationId);
    return conversation.bookmarks ?? [];
  }

  /** Seed the default '#general' channel if the workspace has none. Idempotent (fixed id). */
  async ensureDefaultChannels(): Promise<void> {
    const existing = await this.deps.repo.getConversation(DEFAULT_CHANNEL_ID);
    if (existing) return;
    const channel: Conversation = {
      id: DEFAULT_CHANNEL_ID,
      kind: 'channel',
      name: DEFAULT_CHANNEL_NAME,
      memberEmails: [],
      createdAt: this.deps.clock.now().toISOString(),
    };
    await this.deps.repo.saveConversation(channel);
  }
}
