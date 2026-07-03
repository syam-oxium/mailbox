/**
 * SYS-CAL-004 — Shared calendars + delegation permission levels.
 */

export type CalendarPermission = 'none' | 'freebusy' | 'read' | 'write' | 'manage';

const RANK: Record<CalendarPermission, number> = {
  none: 0,
  freebusy: 1,
  read: 2,
  write: 3,
  manage: 4,
};

export interface CalendarGrant {
  userId: string;
  permission: CalendarPermission;
}

export function effectivePermission(
  ownerId: string,
  grants: CalendarGrant[],
  userId: string,
): CalendarPermission {
  if (userId === ownerId) return 'manage';
  const grant = grants.find((g) => g.userId === userId);
  return grant?.permission ?? 'none';
}

export function canAtLeast(have: CalendarPermission, need: CalendarPermission): boolean {
  return RANK[have] >= RANK[need];
}
