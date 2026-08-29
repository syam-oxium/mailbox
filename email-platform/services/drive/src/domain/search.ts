import type { DriveNode, DriveNodeKind } from './node';

/**
 * Drive search (SYS-DRV): finding a file by name across the owner's whole Drive, not just the open
 * folder. Drive stores opaque blobs — there is no content index — so free text matches the NAME
 * (and its extension); everything else narrows through operators: `type:`, `ext:`, `after:` /
 * `before:`, `larger:` / `smaller:`, `in:trash`. Kept pure: parsing, matching and ranking only —
 * no IO, no store access. The service walks the tree; this module decides what matches and how
 * well.
 */

/** Coarse file families the `type:` operator (and the UI's filter chips) select on. */
export type DriveCategory =
  'folder' | 'image' | 'video' | 'audio' | 'archive' | 'pdf' | 'document' | 'other';

export interface DriveQuery {
  /** Free-text tokens, lower-cased and ANDed together; quoted phrases arrive as one token. */
  terms: string[];
  /** `type:file` / `type:folder`. */
  kind?: DriveNodeKind;
  /** `type:image` and friends — a family, not a single content type. */
  category?: DriveCategory;
  /** `ext:pdf ext:docx` — ORed, dot-less and lower-cased. */
  extensions: string[];
  /** `after:YYYY-MM-DD` / `before:YYYY-MM-DD`, inclusive day bounds compared on the UTC date. */
  after?: string;
  before?: string;
  /** `larger:10mb` / `smaller:2gb`, inclusive byte bounds (1024-based units). */
  minSizeBytes?: number;
  maxSizeBytes?: number;
  /** `in:trash` — search the trash instead of live items. */
  inTrash?: boolean;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const SIZE = /^(\d+(?:\.\d+)?)\s*(b|kb|mb|gb|tb)?$/;
const SIZE_UNITS: Record<string, number> = {
  b: 1,
  kb: 1024,
  mb: 1024 ** 2,
  gb: 1024 ** 3,
  tb: 1024 ** 4,
};
const CATEGORIES: DriveCategory[] = [
  'folder',
  'image',
  'video',
  'audio',
  'archive',
  'pdf',
  'document',
  'other',
];

/** An empty query would match the entire Drive; callers show a prompt instead of a dump. */
export function isEmptyQuery(query: DriveQuery): boolean {
  return (
    query.terms.length === 0 &&
    query.extensions.length === 0 &&
    query.kind === undefined &&
    query.category === undefined &&
    query.after === undefined &&
    query.before === undefined &&
    query.minSizeBytes === undefined &&
    query.maxSizeBytes === undefined &&
    query.inTrash !== true
  );
}

/**
 * Parse a raw search box string. Unknown operators (and malformed values) degrade to free text
 * rather than erroring — a search box must never reject what someone typed.
 */
export function parseDriveQuery(raw: string): DriveQuery {
  const query: DriveQuery = { terms: [], extensions: [] };
  for (const token of tokenize(raw)) {
    const operator = /^(\w+):(.+)$/.exec(token.raw);
    if (token.quoted || !operator) {
      if (token.raw !== '') query.terms.push(token.raw.toLowerCase());
      continue;
    }
    const [, key, rawValue] = operator;
    const value = unquote(rawValue as string).toLowerCase();
    if (!applyOperator(query, (key as string).toLowerCase(), value)) {
      query.terms.push(token.raw.toLowerCase());
    }
  }
  return query;
}

/** True when the operator was understood; false sends the whole token back to free text. */
function applyOperator(query: DriveQuery, key: string, value: string): boolean {
  switch (key) {
    case 'type':
    case 'is':
      if (value === 'file' || value === 'folder') {
        query.kind = value;
        if (value === 'folder') query.category = 'folder';
        return true;
      }
      if ((CATEGORIES as string[]).includes(value)) {
        query.category = value as DriveCategory;
        query.kind = 'file';
        return true;
      }
      if (value === 'trashed') {
        query.inTrash = true;
        return true;
      }
      return false;
    case 'ext': {
      const ext = value.replace(/^\./, '');
      if (ext === '') return false;
      query.extensions = [...query.extensions, ext];
      query.kind = 'file';
      return true;
    }
    case 'in':
      if (value === 'trash') {
        query.inTrash = true;
        return true;
      }
      if (value === 'drive') {
        query.inTrash = false;
        return true;
      }
      return false;
    case 'after':
    case 'before': {
      if (!DATE.test(value)) return false;
      if (key === 'after') query.after = value;
      else query.before = value;
      return true;
    }
    case 'larger':
    case 'smaller': {
      const size = parseSize(value);
      if (size === null) return false;
      if (key === 'larger') query.minSizeBytes = size;
      else query.maxSizeBytes = size;
      query.kind = 'file';
      return true;
    }
    default:
      return false;
  }
}

/** `10mb` → 10485760; bare numbers are bytes. Null for anything unparseable. */
export function parseSize(value: string): number | null {
  const match = SIZE.exec(value.trim());
  if (!match) return null;
  const amount = Number(match[1]);
  if (!Number.isFinite(amount) || amount < 0) return null;
  return Math.floor(amount * (SIZE_UNITS[match[2] ?? 'b'] as number));
}

/** Lower-cased extension without the dot, or '' when the name carries none. */
export function extensionOf(name: string): string {
  const dot = name.lastIndexOf('.');
  if (dot <= 0 || dot === name.length - 1) return '';
  return name.slice(dot + 1).toLowerCase();
}

/** The family a node belongs to — content type first, then the filename extension. */
export function categoryOf(node: Pick<DriveNode, 'kind' | 'name' | 'contentType'>): DriveCategory {
  if (node.kind === 'folder') return 'folder';
  const type = (node.contentType ?? '').toLowerCase();
  if (type.startsWith('image/')) return 'image';
  if (type.startsWith('video/')) return 'video';
  if (type.startsWith('audio/')) return 'audio';
  if (type.includes('pdf')) return 'pdf';
  if (type.includes('zip') || type.includes('compressed') || type.includes('tar')) return 'archive';
  if (type.startsWith('text/') || type.includes('document') || type.includes('sheet')) {
    return 'document';
  }
  return categoryFromExtension(extensionOf(node.name));
}

function categoryFromExtension(ext: string): DriveCategory {
  if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp', 'heic', 'avif'].includes(ext)) {
    return 'image';
  }
  if (['mp4', 'mov', 'webm', 'mkv', 'avi', 'm4v'].includes(ext)) return 'video';
  if (['mp3', 'wav', 'm4a', 'aac', 'ogg', 'flac'].includes(ext)) return 'audio';
  if (['zip', 'gz', 'tar', 'tgz', 'rar', '7z', 'bz2'].includes(ext)) return 'archive';
  if (ext === 'pdf') return 'pdf';
  if (
    ['doc', 'docx', 'odt', 'rtf', 'txt', 'md', 'csv', 'xls', 'xlsx', 'ods', 'ppt', 'pptx'].includes(
      ext,
    )
  ) {
    return 'document';
  }
  return 'other';
}

/**
 * Does this node satisfy every clause of the query? Trash membership is decided by the caller
 * (only trash ROOTS carry `trashedAt`, so reachability needs the tree) and passed in.
 */
export function matchesDriveQuery(
  node: DriveNode,
  query: DriveQuery,
  context: { trashed: boolean },
): boolean {
  if (context.trashed !== (query.inTrash === true)) return false;
  if (query.kind && node.kind !== query.kind) return false;
  if (query.category && categoryOf(node) !== query.category) return false;
  if (query.extensions.length > 0 && !query.extensions.includes(extensionOf(node.name))) {
    return false;
  }
  const day = node.updatedAt.slice(0, 10);
  if (query.after && day < query.after) return false;
  if (query.before && day > query.before) return false;
  if (query.minSizeBytes !== undefined && node.sizeBytes < query.minSizeBytes) return false;
  if (query.maxSizeBytes !== undefined && node.sizeBytes > query.maxSizeBytes) return false;
  const haystack = node.name.toLowerCase();
  return query.terms.every((term) => haystack.includes(term));
}

/**
 * Relevance for a name that already matched: exact name beats a prefix, which beats a word start,
 * which beats a match buried mid-word. Filter-only queries (no free text) score 0 and the caller
 * falls back to recency.
 */
export function scoreDriveMatch(node: DriveNode, query: DriveQuery): number {
  if (query.terms.length === 0) return 0;
  const name = node.name.toLowerCase();
  const stem = stemOf(name);
  let total = 0;
  for (const term of query.terms) {
    if (name === term || stem === term) total += 100;
    else if (name.startsWith(term)) total += 60;
    else if (wordStarts(name, term)) total += 40;
    else if (name.includes(term)) total += 20;
  }
  return Math.round(total / query.terms.length);
}

function stemOf(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(0, dot) : name;
}

/** Does the term start a word inside the name (space, dash, underscore or dot boundary)? */
function wordStarts(name: string, term: string): boolean {
  let from = 0;
  for (;;) {
    const at = name.indexOf(term, from);
    if (at === -1) return false;
    if (at === 0 || /[\s\-_.()[\]]/.test(name[at - 1] as string)) return true;
    from = at + 1;
  }
}

interface Token {
  raw: string;
  quoted: boolean;
}

/** Split on whitespace, keeping "quoted phrases" (and `key:"quoted values"`) as one token. */
function tokenize(raw: string): Token[] {
  const tokens: Token[] = [];
  const pattern = /"([^"]*)"|(\S+)/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(raw)) !== null) {
    if (match[1] !== undefined) tokens.push({ raw: match[1].trim(), quoted: true });
    else tokens.push({ raw: match[2] as string, quoted: false });
  }
  return tokens;
}

function unquote(value: string): string {
  return value.startsWith('"') && value.endsWith('"') && value.length >= 2
    ? value.slice(1, -1)
    : value;
}
