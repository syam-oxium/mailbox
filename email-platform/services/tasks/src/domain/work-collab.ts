/**
 * SYS-TSK-002 — Collaboration records on a work item: user comments and the append-only
 * activity trail written by the service whenever a tracked property changes.
 */

export interface WorkComment {
  id: string;
  itemId: string;
  authorId: string;
  body: string;
  createdAt: string;
  editedAt?: string | null;
}

/**
 * One property change. `field` is a stable machine key ('state', 'priority', 'assignee', …);
 * `from`/`to` hold display values resolved at write time (state names, label names, user ids)
 * so the trail stays readable even after the referenced entity is renamed or deleted.
 */
export interface WorkActivity {
  id: string;
  itemId: string;
  projectId: string;
  actorId: string;
  at: string;
  field: string;
  from?: string | null;
  to?: string | null;
}
