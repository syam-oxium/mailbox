/**
 * The shape of a Drive search — shared by the server page that runs it and the client components
 * that edit it. Deliberately NOT a 'use client' module: values imported from one become client
 * references, and the server page needs to read these option lists itself.
 */

export interface DriveSearchFilters {
  /** Free text (may also carry raw operators — `type:pdf`, `larger:10mb`, …). */
  q: string;
  /** A `type:` family, or 'any'. */
  type: string;
  /** A relative "modified" window the results page turns into `after:YYYY-MM-DD`. */
  when: string;
  /** Folder to search inside, or null for the whole Drive. */
  within: string | null;
  trash: boolean;
}

export const TYPE_OPTIONS = [
  { value: 'any', label: 'Any type' },
  { value: 'folder', label: 'Folders' },
  { value: 'document', label: 'Documents' },
  { value: 'pdf', label: 'PDFs' },
  { value: 'image', label: 'Images' },
  { value: 'video', label: 'Video' },
  { value: 'audio', label: 'Audio' },
  { value: 'archive', label: 'Archives' },
] as const;

export const WHEN_OPTIONS = [
  { value: 'any', label: 'Any time' },
  { value: '7d', label: 'Last 7 days' },
  { value: '30d', label: 'Last 30 days' },
  { value: '1y', label: 'Last year' },
] as const;

export const PLACE_OPTIONS = [
  { value: 'drive', label: 'My Drive' },
  { value: 'folder', label: 'This folder' },
  { value: 'trash', label: 'Trash' },
] as const;

/** Build the results URL — omitting defaults keeps the address bar readable. */
export function searchHref(filters: DriveSearchFilters): string {
  const params = new URLSearchParams();
  params.set('q', filters.q.trim());
  if (filters.type !== 'any') params.set('type', filters.type);
  if (filters.when !== 'any') params.set('when', filters.when);
  if (filters.within) params.set('in', filters.within);
  if (filters.trash) params.set('trash', '1');
  return `/mail/drive/search?${params.toString()}`;
}
