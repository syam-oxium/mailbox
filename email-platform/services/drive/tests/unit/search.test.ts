import { describe, expect, it } from 'vitest';
import {
  categoryOf,
  extensionOf,
  isEmptyQuery,
  matchesDriveQuery,
  parseDriveQuery,
  parseSize,
  scoreDriveMatch,
  type DriveNode,
} from '../../src/index';

function node(overrides: Partial<DriveNode> = {}): DriveNode {
  return {
    id: 'drv-1',
    orgId: 'org-a',
    ownerEmail: 'alice@acme.com',
    parentId: null,
    kind: 'file',
    name: 'Quarterly report.pdf',
    contentType: 'application/pdf',
    sizeBytes: 2048,
    blobId: 'driveblob_1',
    createdAt: '2026-05-01T10:00:00.000Z',
    updatedAt: '2026-05-01T10:00:00.000Z',
    trashedAt: null,
    ...overrides,
  };
}

const LIVE = { trashed: false };

describe('parseDriveQuery', () => {
  it('lower-cases free text and keeps quoted phrases whole', () => {
    const query = parseDriveQuery('Budget "Q3 Report" plan');
    expect(query.terms).toEqual(['budget', 'q3 report', 'plan']);
  });

  it('reads the type, ext, date and size operators', () => {
    const query = parseDriveQuery(
      'type:image ext:PNG after:2026-01-01 before:2026-06-30 larger:1mb smaller:2gb',
    );
    expect(query.category).toBe('image');
    expect(query.kind).toBe('file');
    expect(query.extensions).toEqual(['png']);
    expect(query.after).toBe('2026-01-01');
    expect(query.before).toBe('2026-06-30');
    expect(query.minSizeBytes).toBe(1024 * 1024);
    expect(query.maxSizeBytes).toBe(2 * 1024 ** 3);
  });

  it('treats in:trash and type:folder as their own filters', () => {
    expect(parseDriveQuery('in:trash').inTrash).toBe(true);
    const folders = parseDriveQuery('type:folder');
    expect(folders.kind).toBe('folder');
    expect(folders.category).toBe('folder');
  });

  it('degrades unknown or malformed operators to free text instead of erroring', () => {
    expect(parseDriveQuery('colour:red').terms).toEqual(['colour:red']);
    expect(parseDriveQuery('after:yesterday').terms).toEqual(['after:yesterday']);
    expect(parseDriveQuery('larger:huge').terms).toEqual(['larger:huge']);
  });

  it('recognises an empty query so callers can prompt instead of dumping the Drive', () => {
    expect(isEmptyQuery(parseDriveQuery('   '))).toBe(true);
    expect(isEmptyQuery(parseDriveQuery('in:trash'))).toBe(false);
    expect(isEmptyQuery(parseDriveQuery('report'))).toBe(false);
  });
});

describe('parseSize / extensionOf / categoryOf', () => {
  it('parses 1024-based sizes and rejects nonsense', () => {
    expect(parseSize('10')).toBe(10);
    expect(parseSize('10kb')).toBe(10240);
    expect(parseSize('1.5mb')).toBe(Math.floor(1.5 * 1024 * 1024));
    expect(parseSize('-1')).toBeNull();
    expect(parseSize('big')).toBeNull();
  });

  it('extracts extensions, ignoring dot-files and trailing dots', () => {
    expect(extensionOf('report.PDF')).toBe('pdf');
    expect(extensionOf('archive.tar.gz')).toBe('gz');
    expect(extensionOf('.env')).toBe('');
    expect(extensionOf('noext')).toBe('');
    expect(extensionOf('trailing.')).toBe('');
  });

  it('classifies by content type first, then by extension', () => {
    expect(categoryOf(node({ kind: 'folder' }))).toBe('folder');
    expect(categoryOf(node({ contentType: 'image/png' }))).toBe('image');
    expect(categoryOf(node({ contentType: 'application/pdf' }))).toBe('pdf');
    expect(categoryOf(node({ contentType: 'application/zip' }))).toBe('archive');
    expect(categoryOf(node({ contentType: '', name: 'notes.docx' }))).toBe('document');
    expect(categoryOf(node({ contentType: '', name: 'clip.mp4' }))).toBe('video');
    expect(categoryOf(node({ contentType: 'application/octet-stream', name: 'blob.bin' }))).toBe(
      'other',
    );
  });
});

describe('matchesDriveQuery', () => {
  it('ANDs free-text terms against the name, case-insensitively', () => {
    expect(matchesDriveQuery(node(), parseDriveQuery('quarterly'), LIVE)).toBe(true);
    expect(matchesDriveQuery(node(), parseDriveQuery('QUARTERLY report'), LIVE)).toBe(true);
    expect(matchesDriveQuery(node(), parseDriveQuery('quarterly invoice'), LIVE)).toBe(false);
  });

  it('keeps live and trashed results apart', () => {
    const query = parseDriveQuery('report');
    expect(matchesDriveQuery(node(), query, { trashed: true })).toBe(false);
    expect(matchesDriveQuery(node(), parseDriveQuery('report in:trash'), { trashed: true })).toBe(
      true,
    );
  });

  it('applies the type, extension, date and size filters', () => {
    expect(matchesDriveQuery(node(), parseDriveQuery('type:image'), LIVE)).toBe(false);
    expect(matchesDriveQuery(node(), parseDriveQuery('type:pdf'), LIVE)).toBe(true);
    expect(matchesDriveQuery(node(), parseDriveQuery('ext:docx'), LIVE)).toBe(false);
    expect(matchesDriveQuery(node(), parseDriveQuery('after:2026-06-01'), LIVE)).toBe(false);
    expect(matchesDriveQuery(node(), parseDriveQuery('after:2026-05-01'), LIVE)).toBe(true);
    expect(matchesDriveQuery(node(), parseDriveQuery('before:2026-05-01'), LIVE)).toBe(true);
    expect(matchesDriveQuery(node(), parseDriveQuery('larger:1kb'), LIVE)).toBe(true);
    expect(matchesDriveQuery(node(), parseDriveQuery('larger:1mb'), LIVE)).toBe(false);
    expect(matchesDriveQuery(node(), parseDriveQuery('smaller:1kb'), LIVE)).toBe(false);
  });
});

describe('scoreDriveMatch', () => {
  it('ranks exact names over prefixes over word starts over buried matches', () => {
    const query = parseDriveQuery('report');
    const exact = scoreDriveMatch(node({ name: 'report.pdf' }), query);
    const prefix = scoreDriveMatch(node({ name: 'reporting-2026.pdf' }), query);
    const wordStart = scoreDriveMatch(node({ name: 'Quarterly report.pdf' }), query);
    const buried = scoreDriveMatch(node({ name: 'xreportx.pdf' }), query);
    expect(exact).toBeGreaterThan(prefix);
    expect(prefix).toBeGreaterThan(wordStart);
    expect(wordStart).toBeGreaterThan(buried);
    expect(buried).toBeGreaterThan(0);
  });

  it('scores filter-only queries 0 so the caller falls back to recency', () => {
    expect(scoreDriveMatch(node(), parseDriveQuery('type:pdf'))).toBe(0);
  });
});
