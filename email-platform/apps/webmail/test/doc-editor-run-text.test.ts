import { describe, expect, it } from 'vitest';
import type { Run } from '@email-platform/doc-authoring/domain/blocks';
import {
  domToRuns,
  runsEqual,
  runsToHtml,
  variableChipText,
  type NodeLike,
} from '../app/mail/documents/editor/[id]/run-text';

const display = { values: { 'Client.Co': 'Acme' }, defs: [{ name: 'X', label: 'X', sample: 'S' }] };

// ── tiny NodeLike builders ───────────────────────────────────────────────────
const text = (value: string): NodeLike => ({
  nodeType: 3,
  nodeName: '#text',
  nodeValue: value,
  childNodes: [],
});
const el = (
  name: string,
  children: NodeLike[],
  attrs: Record<string, string> = {},
): NodeLike => ({
  nodeType: 1,
  nodeName: name,
  childNodes: children,
  getAttribute: (n: string) => attrs[n] ?? null,
});

describe('runsToHtml', () => {
  it('escapes text and nests mark tags', () => {
    const runs: Run[] = [{ text: '<a & b>', bold: true, italic: true, underline: true }];
    expect(runsToHtml(runs, display)).toBe('<b><i><u>&lt;a &amp; b&gt;</u></i></b>');
  });

  it('renders newlines as <br> and variables as chips', () => {
    const runs: Run[] = [{ text: 'a\nb' }, { variable: 'Client.Co' }, { variable: 'Missing' }];
    const html = runsToHtml(runs, display);
    expect(html).toContain('a<br>b');
    expect(html).toContain('data-var="Client.Co"');
    expect(html).toContain('doc-var--bound');
    expect(html).toContain('>Acme<');
    expect(html).toContain('>[Missing]<');
  });

  it('resolves chip text: value → sample → bracketed name', () => {
    expect(variableChipText('Client.Co', display)).toBe('Acme');
    expect(variableChipText('X', display)).toBe('S');
    expect(variableChipText('Nope', display)).toBe('[Nope]');
  });
});

describe('domToRuns', () => {
  it('parses marks from tags and merges adjacent same-mark text', () => {
    const root = el('DIV', [
      text('plain '),
      el('B', [text('bo')]),
      el('STRONG', [text('ld')]),
      el('I', [text(' it')]),
      el('U', [text(' un')]),
    ]);
    expect(domToRuns(root)).toEqual([
      { text: 'plain ' },
      { text: 'bold', bold: true },
      { text: ' it', italic: true },
      { text: ' un', underline: true },
    ]);
  });

  it('parses chips back into variable runs even when nested in marks', () => {
    const root = el('DIV', [
      el('B', [el('SPAN', [text('Acme')], { 'data-var': 'Client.Co' })]),
      text(' tail'),
    ]);
    expect(domToRuns(root)).toEqual([{ variable: 'Client.Co' }, { text: ' tail' }]);
  });

  it('turns <br> and block boundaries into newlines', () => {
    const root = el('DIV', [text('one'), el('BR', []), text('two')]);
    expect(domToRuns(root)).toEqual([{ text: 'one\ntwo' }]);
    const divs = el('DIV', [el('DIV', [text('a')]), el('DIV', [text('b')])]);
    expect(domToRuns(divs)).toEqual([{ text: 'a\nb' }]);
  });

  it('reads execCommand-style inline styles', () => {
    const root = el('DIV', [
      el('SPAN', [text('heavy')], { style: 'font-weight: 700' }),
      el('SPAN', [text(' lean')], { style: 'font-style: italic; text-decoration: underline' }),
    ]);
    expect(domToRuns(root)).toEqual([
      { text: 'heavy', bold: true },
      { text: ' lean', italic: true, underline: true },
    ]);
  });

  it('round-trips through runsToHtml structurally', () => {
    const runs: Run[] = [
      { text: 'Hello ' },
      { text: 'bold', bold: true },
      { variable: 'Client.Co' },
      { text: '\nnext line' },
    ];
    // Simulate the browser parsing our HTML back: build the equivalent NodeLike tree.
    const tree = el('DIV', [
      text('Hello '),
      el('B', [text('bold')]),
      el('SPAN', [text('Acme')], { 'data-var': 'Client.Co' }),
      el('BR', []),
      text('next line'),
    ]);
    expect(runsEqual(domToRuns(tree), runs)).toBe(true);
  });
});

describe('runsEqual', () => {
  it('normalises absent marks to false and detects real differences', () => {
    expect(runsEqual([{ text: 'a' }], [{ text: 'a', bold: undefined } as Run])).toBe(true);
    expect(runsEqual([{ text: 'a' }], [{ text: 'a', bold: true }])).toBe(false);
    expect(runsEqual([{ variable: 'v' }], [{ variable: 'v' }])).toBe(true);
    expect(runsEqual([{ variable: 'v' }], [{ text: 'v' }])).toBe(false);
  });
});
