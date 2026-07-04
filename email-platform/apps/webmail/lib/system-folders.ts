/**
 * Client-safe list of the system mail folders + a membership check. Mirrors the mailbox domain's
 * SYSTEM_FOLDERS, kept here so CLIENT components (the app rail, the shell) can decide "is this a mail
 * route?" WITHOUT importing the `@email-platform/mailbox` service index — that barrel re-exports
 * node-only adapters (node:fs, nodemailer) which must never reach the browser bundle. See the
 * client/server import-boundary rule.
 */
export const SYSTEM_FOLDERS = [
  'Inbox',
  'Starred',
  'Snoozed',
  'Sent',
  'Drafts',
  'Spam',
  'Trash',
  'Archive',
] as const;

export function isSystemFolder(name: string): boolean {
  return (SYSTEM_FOLDERS as readonly string[]).includes(name);
}
