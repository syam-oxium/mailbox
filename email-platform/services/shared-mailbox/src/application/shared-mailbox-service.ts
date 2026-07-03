import { ConflictError, NotFoundError, PermissionDeniedError } from '@email-platform/domain-core';
import { can, type Member, type SharedMailbox, type SmbRole } from '../domain/shared-mailbox';
import {
  canTransition,
  parseMentions,
  type SharedConversation,
  type WorkflowState,
} from '../domain/conversation';
import { detectCollisions, isReplyingCollision, type Activity } from '../domain/presence';
import { computeSla, pickAssignee, type SlaPolicy, type SlaStatus } from '../domain/sla';
import type { Clock, IdGenerator, RealtimePort, SmbRepo } from '../ports/outbound/ports';

export interface SmbDeps {
  repo: SmbRepo;
  realtime: RealtimePort;
  clock: Clock;
  ids: IdGenerator;
}

export class SharedMailboxService {
  constructor(private readonly deps: SmbDeps) {}

  private async load(id: string): Promise<SharedMailbox> {
    const mb = await this.deps.repo.getMailbox(id);
    if (!mb) throw new NotFoundError('Shared mailbox not found');
    return mb;
  }

  async create(name: string, address: string, owner: string): Promise<SharedMailbox> {
    const mb: SharedMailbox = {
      id: this.deps.ids.next('smb'),
      name,
      address,
      members: [{ userId: owner, role: 'manager' }],
    };
    await this.deps.repo.saveMailbox(mb);
    return mb;
  }

  async addMember(actor: string, mailboxId: string, userId: string, role: SmbRole): Promise<void> {
    const mb = await this.load(mailboxId);
    if (!can(mb, actor, 'smb.manage_members')) {
      throw new PermissionDeniedError('Cannot manage members');
    }
    const members: Member[] = [...mb.members.filter((m) => m.userId !== userId), { userId, role }];
    await this.deps.repo.saveMailbox({ ...mb, members });
  }

  async listConversations(mailboxId: string): Promise<SharedConversation[]> {
    return this.deps.repo.conversations(mailboxId);
  }

  async getMailbox(mailboxId: string): Promise<SharedMailbox> {
    return this.load(mailboxId);
  }

  async openConversation(mailboxId: string, subject: string): Promise<SharedConversation> {
    await this.load(mailboxId);
    const convo: SharedConversation = {
      id: this.deps.ids.next('conv'),
      sharedMailboxId: mailboxId,
      subject,
      state: 'open',
      assigneeUserId: null,
      notes: [],
      createdAt: this.deps.clock.now().toISOString(),
    };
    await this.deps.repo.saveConversation(convo);
    return convo;
  }

  private async loadConvo(id: string): Promise<SharedConversation> {
    const c = await this.deps.repo.getConversation(id);
    if (!c) throw new NotFoundError('Conversation not found');
    return c;
  }

  async assign(
    actor: string,
    conversationId: string,
    assigneeUserId: string | null,
  ): Promise<SharedConversation> {
    const convo = await this.loadConvo(conversationId);
    const mb = await this.load(convo.sharedMailboxId);
    if (!can(mb, actor, 'smb.assign')) throw new PermissionDeniedError('Cannot assign');

    const next: SharedConversation = {
      ...convo,
      assigneeUserId,
      state: assigneeUserId ? 'assigned' : 'open',
    };
    await this.deps.repo.saveConversation(next);
    await this.deps.realtime.publish(
      'smb.assignment.changed',
      {
        conversationId,
        sharedMailboxId: convo.sharedMailboxId,
        assigneeUserId,
        actorUserId: actor,
        at: this.deps.clock.now().toISOString(),
      },
      `assign:${conversationId}:${this.deps.clock.now().getTime()}`,
    );
    return next;
  }

  async autoAssign(actor: string, conversationId: string): Promise<SharedConversation> {
    const convo = await this.loadConvo(conversationId);
    const mb = await this.load(convo.sharedMailboxId);
    const all = await this.deps.repo.conversations(mb.id);
    const load = new Map<string, number>();
    for (const c of all) {
      if (c.assigneeUserId && c.state !== 'closed') {
        load.set(c.assigneeUserId, (load.get(c.assigneeUserId) ?? 0) + 1);
      }
    }
    const assignee = pickAssignee(mb.members, load);
    if (!assignee) throw new ConflictError('No eligible assignee');
    return this.assign(actor, conversationId, assignee);
  }

  async transition(
    actor: string,
    conversationId: string,
    to: WorkflowState,
  ): Promise<SharedConversation> {
    const convo = await this.loadConvo(conversationId);
    const mb = await this.load(convo.sharedMailboxId);
    if (to === 'closed' && !can(mb, actor, 'smb.close')) {
      throw new PermissionDeniedError('Cannot close');
    }
    if (!canTransition(convo.state, to)) {
      throw new ConflictError(`Illegal transition ${convo.state} -> ${to}`);
    }
    const next: SharedConversation = {
      ...convo,
      state: to,
      ...(to === 'closed' ? { closedAt: this.deps.clock.now().toISOString() } : {}),
    };
    await this.deps.repo.saveConversation(next);
    return next;
  }

  async addNote(actor: string, conversationId: string, body: string): Promise<SharedConversation> {
    const convo = await this.loadConvo(conversationId);
    const mb = await this.load(convo.sharedMailboxId);
    if (!can(mb, actor, 'smb.note')) throw new PermissionDeniedError('Cannot add notes');
    const now = this.deps.clock.now().toISOString();
    const next: SharedConversation = {
      ...convo,
      notes: [
        ...convo.notes,
        {
          id: this.deps.ids.next('note'),
          authorId: actor,
          body,
          mentions: parseMentions(body),
          at: now,
        },
      ],
      firstResponseAt: convo.firstResponseAt ?? now,
    };
    await this.deps.repo.saveConversation(next);
    return next;
  }

  // ---- Presence / collision (Doc-1 SYS-SMB-005) ----
  async startActivity(
    userId: string,
    conversationId: string,
    activity: Activity,
  ): Promise<boolean> {
    await this.deps.repo.setPresence({
      conversationId,
      userId,
      activity,
      at: this.deps.clock.now().toISOString(),
    });
    const entries = await this.deps.repo.presence();
    const collisions = detectCollisions(entries);
    const collided = collisions.has(conversationId);
    if (collided) {
      await this.deps.realtime.publish(
        'smb.collision.detected',
        {
          conversationId,
          sharedMailboxId: (await this.loadConvo(conversationId)).sharedMailboxId,
          userId,
          activity,
          at: this.deps.clock.now().toISOString(),
        },
        `collision:${conversationId}:${userId}:${this.deps.clock.now().getTime()}`,
      );
    }
    return collided;
  }

  async stopActivity(userId: string, conversationId: string): Promise<void> {
    await this.deps.repo.clearPresence(conversationId, userId);
  }

  async replyingCollision(conversationId: string): Promise<boolean> {
    return isReplyingCollision(await this.deps.repo.presence(), conversationId);
  }

  async sla(conversationId: string, policy: SlaPolicy): Promise<SlaStatus> {
    const convo = await this.loadConvo(conversationId);
    return computeSla(convo, policy, this.deps.clock.now());
  }
}
