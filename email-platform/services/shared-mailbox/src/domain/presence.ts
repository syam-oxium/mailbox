/** Presence & collision detection (Doc-1 SYS-SMB-005). */
export type Activity = 'viewing' | 'replying';

export interface PresenceEntry {
  conversationId: string;
  userId: string;
  activity: Activity;
  at: string;
}

/** Two or more users active on the same conversation is a collision; replying outranks viewing. */
export function detectCollisions(entries: PresenceEntry[]): Map<string, PresenceEntry[]> {
  const byConv = new Map<string, PresenceEntry[]>();
  for (const e of entries) {
    const arr = byConv.get(e.conversationId) ?? [];
    arr.push(e);
    byConv.set(e.conversationId, arr);
  }
  const collisions = new Map<string, PresenceEntry[]>();
  for (const [conv, list] of byConv) {
    const distinctUsers = new Set(list.map((l) => l.userId));
    if (distinctUsers.size > 1) collisions.set(conv, list);
  }
  return collisions;
}

export function isReplyingCollision(entries: PresenceEntry[], conversationId: string): boolean {
  const replying = entries.filter(
    (e) => e.conversationId === conversationId && e.activity === 'replying',
  );
  return new Set(replying.map((r) => r.userId)).size > 1;
}
