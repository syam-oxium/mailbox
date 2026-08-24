import { describe, expect, it } from 'vitest';
import path from 'node:path';
import { uniquePath } from '../../src/main/downloads/downloads';

const DIR = path.join('/Users/someone', 'Downloads');
const target = path.join(DIR, 'invoice.pdf');

describe('uniquePath', () => {
  it('uses the requested name when nothing is in the way', () => {
    expect(uniquePath(target, () => false)).toBe(target);
  });

  it('never overwrites an existing file', () => {
    const taken = new Set([target]);
    expect(uniquePath(target, (candidate) => taken.has(candidate))).toBe(
      path.join(DIR, 'invoice (2).pdf'),
    );
  });

  it('keeps counting past several collisions', () => {
    const taken = new Set([target, path.join(DIR, 'invoice (2).pdf')]);
    expect(uniquePath(target, (candidate) => taken.has(candidate))).toBe(
      path.join(DIR, 'invoice (3).pdf'),
    );
  });

  it('preserves a multi-part extension host as the stem', () => {
    const archive = path.join(DIR, 'backup.tar.gz');
    expect(uniquePath(archive, (candidate) => candidate === archive)).toBe(
      path.join(DIR, 'backup.tar (2).gz'),
    );
  });

  it('handles a name with no extension', () => {
    const plain = path.join(DIR, 'NOTES');
    expect(uniquePath(plain, (candidate) => candidate === plain)).toBe(path.join(DIR, 'NOTES (2)'));
  });

  it('gives up rather than looping forever when everything is taken', () => {
    expect(uniquePath(target, () => true, 3)).toBe(target);
  });
});
