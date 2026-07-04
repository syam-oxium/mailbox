import { describe, it, expect } from 'vitest';
import { findInlineImageRefs, rewriteInlineImageSrc } from '../../src/domain/inline-images';

describe('inline-images / findInlineImageRefs (SYS-MBX-002)', () => {
  it('detects a relative /api/images/<id> blob url', () => {
    const refs = findInlineImageRefs('<p><img src="/api/images/att_abc123" alt="sig"></p>');
    expect(refs).toEqual([
      {
        match: '/api/images/att_abc123',
        src: '/api/images/att_abc123',
        kind: 'blob',
        blobId: 'att_abc123',
      },
    ]);
  });

  it('detects an absolute <scheme>://<host>/api/images/<id> blob url', () => {
    const refs = findInlineImageRefs('<img src="https://mail.acme.com/api/images/att_XY-9_z">');
    expect(refs).toHaveLength(1);
    expect(refs[0]).toMatchObject({ kind: 'blob', blobId: 'att_XY-9_z' });
  });

  it('detects a base64 image data URI', () => {
    const url = 'data:image/png;base64,iVBORw0KGgoAAAA=';
    const refs = findInlineImageRefs(`<img src="${url}">`);
    expect(refs).toEqual([{ match: url, src: url, kind: 'data', dataUrl: url }]);
  });

  it('accepts jpeg/jpg/gif/webp data URIs', () => {
    const html = [
      '<img src="data:image/jpeg;base64,AAAA">',
      '<img src="data:image/jpg;base64,BBBB">',
      '<img src="data:image/gif;base64,CCCC">',
      '<img src="data:image/webp;base64,DDDD">',
    ].join('');
    expect(findInlineImageRefs(html).map((r) => r.kind)).toEqual(['data', 'data', 'data', 'data']);
  });

  it('ignores cid:, external http(s), and non-image data URIs', () => {
    const html = [
      '<img src="cid:already@embedded">',
      '<img src="https://cdn.example.com/logo.png">',
      '<img src="http://tracker.example.com/x.gif">',
      '<img src="data:text/plain;base64,AAAA">',
      '<img src="data:image/svg+xml;base64,AAAA">',
    ].join('');
    expect(findInlineImageRefs(html)).toEqual([]);
  });

  it('handles single quotes and attribute order variation', () => {
    const html = `<img alt='x' width="10" src='/api/images/att_q1' class="s">`;
    expect(findInlineImageRefs(html)).toEqual([
      { match: '/api/images/att_q1', src: '/api/images/att_q1', kind: 'blob', blobId: 'att_q1' },
    ]);
  });

  it('returns multiple refs and skips empty src', () => {
    const html =
      '<img src="">' + '<img src="/api/images/a">' + '<img src="data:image/gif;base64,ZZ">';
    const refs = findInlineImageRefs(html);
    expect(refs.map((r) => r.kind)).toEqual(['blob', 'data']);
  });
});

describe('inline-images / rewriteInlineImageSrc (SYS-MBX-002)', () => {
  it('rewrites a matching blob src to cid: while preserving other attributes', () => {
    const html = '<img src="/api/images/att_1" alt="sig" width="20">';
    const out = rewriteInlineImageSrc(html, '/api/images/att_1', 'img-1@mailbox.local');
    expect(out).toBe('<img src="cid:img-1@mailbox.local" alt="sig" width="20">');
  });

  it('preserves single-quote style', () => {
    const html = `<img alt='x' src='/api/images/att_1'>`;
    const out = rewriteInlineImageSrc(html, '/api/images/att_1', 'c@d');
    expect(out).toBe(`<img alt='x' src='cid:c@d'>`);
  });

  it('rewrites only the matching image, leaving others untouched', () => {
    const html = '<img src="/api/images/a"><img src="/api/images/b">';
    const out = rewriteInlineImageSrc(html, '/api/images/a', 'cid-a');
    expect(out).toBe('<img src="cid:cid-a"><img src="/api/images/b">');
  });

  it('rewrites a data URI occurrence', () => {
    const url = 'data:image/png;base64,AAAA';
    const out = rewriteInlineImageSrc(`<p><img src="${url}"></p>`, url, 'd1@mailbox.local');
    expect(out).toBe('<p><img src="cid:d1@mailbox.local"></p>');
  });
});
