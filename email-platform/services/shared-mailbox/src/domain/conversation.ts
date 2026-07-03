/** Shared conversation workflow, notes, @mentions (Doc-1 SYS-SMB-003/004). */
export type WorkflowState = 'open' | 'assigned' | 'pending' | 'closed';

export interface InternalNote {
  id: string;
  authorId: string;
  body: string;
  mentions: string[];
  at: string;
}

export interface SharedConversation {
  id: string;
  sharedMailboxId: string;
  subject: string;
  state: WorkflowState;
  assigneeUserId: string | null;
  notes: InternalNote[];
  createdAt: string;
  firstResponseAt?: string;
  closedAt?: string;
}

const VALID_TRANSITIONS: Record<WorkflowState, WorkflowState[]> = {
  open: ['assigned', 'pending', 'closed'],
  assigned: ['pending', 'closed', 'open'],
  pending: ['assigned', 'open', 'closed'],
  closed: ['open'],
};

export function canTransition(from: WorkflowState, to: WorkflowState): boolean {
  return VALID_TRANSITIONS[from].includes(to);
}

/** Extract @mentions (usernames or emails) from a note body. */
export function parseMentions(body: string): string[] {
  const matches = body.match(/@([\w.+-]+(?:@[\w.-]+)?)/g) ?? [];
  return [...new Set(matches.map((m) => m.slice(1)))];
}
