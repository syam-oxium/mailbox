/**
 * Pure view-model helpers for shared-mailbox triage, deep-linkable view state, search operators,
 * and the folder/label model. Kept framework-free so they are exhaustively unit-testable.
 *
 * Covers Doc-2 UI-IA-001 (canonical views), UI-IA-004 / UI-LABEL-003 (deep-linkable state),
 * UI-SEARCH-003 (advanced operators), UI-LABEL-004/005 (folder/label model).
 */

export type TriageView = 'mine' | 'unassigned' | 'all' | 'closed';

export interface Conversation {
  id: string;
  subject: string;
  assignee: string | null;
  status: 'open' | 'closed';
  labels: string[];
  unread: boolean;
}

/** UI-IA-001 — canonical triage views map to ownership/status state. */
export function filterTriage(items: Conversation[], view: TriageView, me: string): Conversation[] {
  switch (view) {
    case 'mine':
      return items.filter((c) => c.assignee === me && c.status === 'open');
    case 'unassigned':
      return items.filter((c) => c.assignee === null && c.status === 'open');
    case 'closed':
      return items.filter((c) => c.status === 'closed');
    case 'all':
    default:
      return items.filter((c) => c.status === 'open');
  }
}

export interface ViewState {
  view: TriageView;
  label?: string;
  sort: 'newest' | 'oldest';
  q?: string;
}

const DEFAULT_VIEW: ViewState = { view: 'all', sort: 'newest' };

/** UI-IA-004 / UI-LABEL-003 — serialise/restore view state so a view is shareable via URL. */
export function viewStateToParams(state: ViewState): URLSearchParams {
  const p = new URLSearchParams();
  p.set('view', state.view);
  p.set('sort', state.sort);
  if (state.label) p.set('label', state.label);
  if (state.q) p.set('q', state.q);
  return p;
}

export function paramsToViewState(params: URLSearchParams | string): ViewState {
  const p = typeof params === 'string' ? new URLSearchParams(params) : params;
  const view = p.get('view');
  const sort = p.get('sort');
  return {
    view: (['mine', 'unassigned', 'all', 'closed'] as const).includes(view as TriageView)
      ? (view as TriageView)
      : DEFAULT_VIEW.view,
    sort: sort === 'oldest' ? 'oldest' : 'newest',
    label: p.get('label') ?? undefined,
    q: p.get('q') ?? undefined,
  };
}

export interface SearchCriteria {
  text: string;
  from?: string;
  subject?: string;
  is?: ('unread' | 'starred')[];
  has?: 'attachment'[];
}

/** UI-SEARCH-003 — parse advanced operators (from:, subject:, is:unread, has:attachment). */
export function parseSearchQuery(query: string): SearchCriteria {
  const criteria: SearchCriteria = { text: '' };
  const free: string[] = [];
  for (const token of query.split(/\s+/).filter(Boolean)) {
    const m = token.match(/^(from|subject|is|has):(.+)$/i);
    if (!m) {
      free.push(token);
      continue;
    }
    const [, key, value] = m;
    if (key.toLowerCase() === 'from') criteria.from = value;
    else if (key.toLowerCase() === 'subject') criteria.subject = value;
    else if (key.toLowerCase() === 'is' && (value === 'unread' || value === 'starred'))
      (criteria.is ??= []).push(value);
    else if (key.toLowerCase() === 'has' && value === 'attachment')
      (criteria.has ??= []).push('attachment');
  }
  criteria.text = free.join(' ');
  return criteria;
}

export const SYSTEM_FOLDER_NAMES = ['Inbox', 'Sent', 'Drafts', 'Spam', 'Trash', 'Archive'] as const;
export type SystemFolder = (typeof SYSTEM_FOLDER_NAMES)[number];

export interface FolderModel {
  system: SystemFolder[];
  userLabels: string[];
}

export function createFolderModel(): FolderModel {
  return { system: [...SYSTEM_FOLDER_NAMES], userLabels: [] };
}

/** UI-LABEL-004/005 — user-label CRUD; system folders are immutable. */
export function addLabel(model: FolderModel, name: string): FolderModel {
  const clean = name.trim();
  if (!clean) throw new Error('Label name is required.');
  if ((SYSTEM_FOLDER_NAMES as readonly string[]).includes(clean)) {
    throw new Error('That name is reserved for a system folder.');
  }
  if (model.userLabels.includes(clean)) return model;
  return { ...model, userLabels: [...model.userLabels, clean].sort() };
}

export function renameLabel(model: FolderModel, from: string, to: string): FolderModel {
  if (!model.userLabels.includes(from)) throw new Error('Label not found.');
  return addLabel({ ...model, userLabels: model.userLabels.filter((l) => l !== from) }, to);
}

export function removeLabel(model: FolderModel, name: string): FolderModel {
  return { ...model, userLabels: model.userLabels.filter((l) => l !== name) };
}
