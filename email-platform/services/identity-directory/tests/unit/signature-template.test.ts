import { describe, it, expect } from 'vitest';
import {
  renderSignatureTemplate,
  SIGNATURE_TEMPLATE_VARIABLES,
} from '../../src/domain/signature-template';

describe('renderSignatureTemplate', () => {
  const vars = {
    name: 'Ada Lovelace',
    email: 'ada@acme.com',
    designation: 'Chief Engineer',
    organization: 'Acme Corp',
    website: 'https://acme.com',
  };

  it('substitutes every supported placeholder', () => {
    const template =
      '<p>{{name}}<br>{{designation}}<br>{{organization}}<br>{{email}}<br>{{website}}</p>';
    expect(renderSignatureTemplate(template, vars)).toBe(
      '<p>Ada Lovelace<br>Chief Engineer<br>Acme Corp<br>ada@acme.com<br>https://acme.com</p>',
    );
  });

  it('replaces a missing/undefined known var with an empty string', () => {
    expect(renderSignatureTemplate('{{name}} — {{designation}}', { name: 'Ada' })).toBe('Ada — ');
    expect(renderSignatureTemplate('{{website}}', {})).toBe('');
  });

  it('is whitespace-tolerant inside the braces', () => {
    expect(renderSignatureTemplate('{{ name }} / {{  email  }}', vars)).toBe(
      'Ada Lovelace / ada@acme.com',
    );
  });

  it('is case-insensitive on the placeholder key', () => {
    expect(renderSignatureTemplate('{{NAME}} {{Email}} {{ WebSite }}', vars)).toBe(
      'Ada Lovelace ada@acme.com https://acme.com',
    );
  });

  it('leaves unrecognised tokens untouched', () => {
    expect(renderSignatureTemplate('{{name}} {{unknown}} {{ foo }}', vars)).toBe(
      'Ada Lovelace {{unknown}} {{ foo }}',
    );
  });

  it('returns the template unchanged when it has no placeholders', () => {
    expect(renderSignatureTemplate('<p>static signature</p>', vars)).toBe(
      '<p>static signature</p>',
    );
  });

  it('exports the full list of supported variable keys for the admin UI', () => {
    expect([...SIGNATURE_TEMPLATE_VARIABLES]).toEqual([
      'name',
      'email',
      'designation',
      'organization',
      'website',
    ]);
  });
});
