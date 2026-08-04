import { describe, it, expect } from 'vitest';
import {
  DEFAULT_WELCOME_SUBJECT,
  DEFAULT_WELCOME_TEMPLATE,
  renderWelcomeEmail,
} from '../../src/domain/welcome-email';
import { DEFAULT_ORGANIZATION_ID, type Organization } from '../../src/domain/organization';

const org = (overrides: Partial<Organization> = {}): Organization => ({
  id: DEFAULT_ORGANIZATION_ID,
  name: 'Acme Corp',
  website: 'https://acme.com',
  documents: [],
  signatureTemplate: '',
  welcomeEnabled: true,
  welcomeSubject: '',
  welcomeTemplate: '',
  createdAt: '2026-01-01T00:00:00.000Z',
  ...overrides,
});

const jane = { name: 'Jane Doe', email: 'jane@acme.com', designation: 'CTO' };

describe('renderWelcomeEmail (per-organisation welcome mail)', () => {
  it('renders the platform defaults with the new user substituted in', () => {
    const mail = renderWelcomeEmail(org(), jane);
    expect(mail).not.toBeNull();
    expect(mail!.subject).toBe('Welcome to Acme Corp');
    expect(mail!.html).toContain('Hi Jane Doe,');
    expect(mail!.html).toContain('<strong>jane@acme.com</strong>');
    expect(mail!.html).toContain('Acme Corp');
  });

  it('uses the organisation’s customised subject and body when set', () => {
    const mail = renderWelcomeEmail(
      org({
        welcomeSubject: '{{organization}}: your {{email}} mailbox',
        welcomeTemplate: '<p>Hello {{name}} ({{designation}}) — see {{website}}</p>',
      }),
      jane,
    );
    expect(mail!.subject).toBe('Acme Corp: your jane@acme.com mailbox');
    expect(mail!.html).toBe('<p>Hello Jane Doe (CTO) — see https://acme.com</p>');
  });

  it('returns null when the organisation disabled welcome emails', () => {
    expect(renderWelcomeEmail(org({ welcomeEnabled: false }), jane)).toBeNull();
  });

  it('never produces a blank subject (unnamed org falls back to "Welcome")', () => {
    const mail = renderWelcomeEmail(org({ name: '' }), jane);
    expect(mail!.subject).toBe('Welcome to');
    const blankSubject = renderWelcomeEmail(
      org({ name: '', welcomeSubject: '{{organization}}' }),
      jane,
    );
    expect(blankSubject!.subject).toBe('Welcome');
  });

  it('HTML-escapes variable values in the body but keeps the subject literal', () => {
    const ana = { name: 'Ana <Costa e Silva>', email: 'ana@acme.com' };
    const mail = renderWelcomeEmail(org({ welcomeSubject: 'Hi {{name}}' }), ana);
    // Body: escaped, so the name renders literally instead of parsing as a strippable tag.
    expect(mail!.html).toContain('Hi Ana &lt;Costa e Silva&gt;,');
    expect(mail!.html).not.toContain('<Costa');
    // Subject: always plain text to mail clients — no escaping.
    expect(mail!.subject).toBe('Hi Ana <Costa e Silva>');
  });

  it('missing designation renders as empty, unknown tokens survive untouched', () => {
    const mail = renderWelcomeEmail(
      org({ welcomeTemplate: '<p>{{designation}}|{{unknown}}</p>' }),
      { name: 'Sam', email: 'sam@acme.com' },
    );
    expect(mail!.html).toBe('<p>|{{unknown}}</p>');
  });

  it('the defaults themselves contain only recognised variables', () => {
    // Guards against a typo'd {{variable}} in the shipped defaults rendering literally.
    const rendered = renderWelcomeEmail(org(), jane)!;
    expect(rendered.subject).not.toMatch(/\{\{/);
    expect(rendered.html).not.toMatch(/\{\{/);
    expect(DEFAULT_WELCOME_SUBJECT).toContain('{{organization}}');
    expect(DEFAULT_WELCOME_TEMPLATE).toContain('{{email}}');
  });
});
