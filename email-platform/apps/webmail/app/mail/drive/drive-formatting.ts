import {
  File as FileIcon,
  FileArchive,
  FileAudio,
  FileImage,
  FileText,
  FileVideo,
  Folder,
} from 'lucide-react';
import { categoryOf } from '@email-platform/drive/domain/search';
import type { DriveEntryVM } from './drive-vm';

/** Row formatting shared by the browse/trash listing and the search results. */

const ICONS = {
  folder: Folder,
  image: FileImage,
  video: FileVideo,
  audio: FileAudio,
  archive: FileArchive,
  pdf: FileText,
  document: FileText,
  other: FileIcon,
} as const;

export function iconFor(entry: DriveEntryVM): typeof FileIcon {
  return ICONS[categoryOf({ kind: entry.kind, name: entry.name, contentType: entry.contentType })];
}

export function formatWhen(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  // Fixed locale: rendered during SSR too — a server/browser locale mismatch is a hydration error.
  return d.toLocaleDateString('en-GB', { month: 'short', day: 'numeric', year: 'numeric' });
}
