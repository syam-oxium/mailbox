/**
 * SYS-CHT-001 — custom, per-user sidebar sections (Slack "Create section"). A SidebarSection is a
 * user-named, collapsible group the user drops channels/DMs into; membership is recorded per-user on
 * `UserConversationState.sectionId` (see conversation.ts). Built-in groups (Starred/Channels/DMs)
 * are NOT sections — only these custom ones are persisted here.
 *
 * Domain is pure: no IO, no clock, no randomness. Ids are injected by the application layer.
 */

/** The longest a section name may be (trimmed); keeps the sidebar heading readable. */
export const MAX_SECTION_NAME_LEN = 50;

export interface SidebarSection {
  id: string;
  /** Owner (normalized email) — sections are strictly per-user. */
  userEmail: string;
  /** User-chosen label, trimmed and non-empty (validated via `validateSectionName`). */
  name: string;
  /** Sort position within the user's custom sections (ascending). */
  order: number;
  /** Whether the section is collapsed in the sidebar; `undefined`/absent = expanded. */
  collapsed?: boolean;
}

/**
 * Pure read-time upgrader: default the NEW optional `collapsed` flag so callers never branch on its
 * absence. Returns a NEW object — the input is never mutated. A legacy row (no `collapsed` key) comes
 * out expanded (`false`), matching the pre-collapse behaviour.
 */
export function normalizeSidebarSection(raw: SidebarSection): SidebarSection {
  return { ...raw, collapsed: raw.collapsed ?? false };
}

/**
 * Validate and normalize a user-supplied section name: trim surrounding whitespace, reject empty, and
 * cap the length at `MAX_SECTION_NAME_LEN`. Returns the cleaned name; throws (via the caller) when the
 * trimmed value is empty. Pure — callers turn a `null` return into their own ValidationError so the
 * domain stays free of the error type wiring.
 */
export function validateSectionName(raw: string): string | null {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return null;
  return trimmed.slice(0, MAX_SECTION_NAME_LEN);
}
