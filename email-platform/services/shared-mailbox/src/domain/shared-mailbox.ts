/** Shared mailbox membership & ACL (Doc-1 SYS-SMB-001/002). */
export type SmbRole = 'viewer' | 'agent' | 'manager';

export interface Member {
  userId: string;
  role: SmbRole;
}

export interface SharedMailbox {
  id: string;
  name: string;
  address: string;
  members: Member[];
}

export type SmbPermission =
  'smb.view' | 'smb.reply' | 'smb.assign' | 'smb.note' | 'smb.manage_members' | 'smb.close';

const ROLE_PERMS: Record<SmbRole, SmbPermission[]> = {
  viewer: ['smb.view'],
  agent: ['smb.view', 'smb.reply', 'smb.assign', 'smb.note', 'smb.close'],
  manager: ['smb.view', 'smb.reply', 'smb.assign', 'smb.note', 'smb.close', 'smb.manage_members'],
};

export function memberRole(mb: SharedMailbox, userId: string): SmbRole | null {
  return mb.members.find((m) => m.userId === userId)?.role ?? null;
}

export function can(mb: SharedMailbox, userId: string, perm: SmbPermission): boolean {
  const role = memberRole(mb, userId);
  return role ? ROLE_PERMS[role].includes(perm) : false;
}
