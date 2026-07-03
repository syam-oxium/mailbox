import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const servicesDir = join(repoRoot, 'services');
const services = readdirSync(servicesDir, { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name);

/** SYS-ARCH-001 / SYS-ENG-008 — every module has a README naming its CAP-* and contracts. */
describe('Module READMEs (SYS-ARCH-001 / SYS-ENG-008)', () => {
  it('discovers the service modules', () => {
    expect(services.length).toBeGreaterThanOrEqual(15);
  });

  for (const name of services) {
    it(`services/${name} has a README naming a CAP-* capability`, () => {
      const readme = join(servicesDir, name, 'README.md');
      expect(existsSync(readme), `${name} is missing README.md`).toBe(true);
      const text = readFileSync(readme, 'utf8');
      expect(text, `${name} README must name a CAP-*`).toMatch(/CAP-[A-Z]+/);
      expect(text, `${name} README must mention contracts`).toMatch(/packages\/contracts/);
    });
  }
});

/** SYS-ARCH-003 / SYS-ENG-001 — hexagonal layout with a pure domain core. */
describe('Hexagonal layout (SYS-ARCH-003)', () => {
  const coreCapabilities = [
    'mailbox',
    'calendar',
    'contacts',
    'inbound-security',
    'security-access',
    'compliance-archival',
    'deliverability',
    'reputation',
    'transport-routing',
  ];
  for (const name of coreCapabilities) {
    it(`services/${name} has domain + application layers`, () => {
      expect(existsSync(join(servicesDir, name, 'src', 'domain'))).toBe(true);
      expect(existsSync(join(servicesDir, name, 'src', 'application'))).toBe(true);
    });
  }
});

/** SYS-ENG-002 — ports backed by in-memory fakes used in unit tests. */
describe('Fake adapters back the ports (SYS-ENG-002)', () => {
  const withFakes = ['mailbox', 'calendar', 'contacts', 'inbound-security', 'compliance-archival'];
  for (const name of withFakes) {
    it(`services/${name} ships an in-memory adapter`, () => {
      expect(
        existsSync(join(servicesDir, name, 'src', 'adapters', 'outbound', 'in-memory.ts')),
      ).toBe(true);
    });
  }
});
