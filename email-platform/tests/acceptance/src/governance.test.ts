import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const read = (p: string) => readFileSync(join(repoRoot, p), 'utf8');

describe('Security-by-design CI gates (SYS-ENG-004)', () => {
  it('ci workflow runs SAST, dependency, and secret scanning plus verify', () => {
    const ci = read('.github/workflows/ci.yml');
    expect(ci).toMatch(/pnpm verify/);
    expect(ci).toMatch(/codeql/i);
    expect(ci).toMatch(/audit/i);
    expect(ci).toMatch(/gitleaks/i);
  });
  it('ships a gitleaks config', () => {
    expect(existsSync(join(repoRoot, '.gitleaks.toml'))).toBe(true);
  });
});

describe('Code review + branch protection (SYS-ENG-007)', () => {
  it('defines CODEOWNERS with a second reviewer on security-sensitive paths', () => {
    const owners = read('.github/CODEOWNERS');
    expect(owners).toMatch(/services\/security-access/);
    expect(owners).toMatch(/@platform\/security/);
    expect(owners).toMatch(/sanitize-html/);
  });
  it('documents required checks and the second-reviewer rule', () => {
    const doc = read('docs/branch-protection.md');
    expect(doc).toMatch(/verify:full/);
    expect(doc).toMatch(/second reviewer/i);
    expect(doc).toMatch(/CodeQL/);
  });
});

describe('Versioned, signed, reproducible releases (SYS-ARCH-006)', () => {
  it('release workflow produces SBOM + cosign signature reproducibly', () => {
    const rel = read('.github/workflows/release.yml');
    expect(rel).toMatch(/SOURCE_DATE_EPOCH/);
    expect(rel).toMatch(/cosign/i);
    expect(rel).toMatch(/sbom/i);
  });
  it('documents verification and reversible upgrades', () => {
    const doc = read('docs/release-integrity.md');
    expect(doc).toMatch(/cosign verify-blob/);
    expect(doc).toMatch(/[Rr]ollback/);
  });
});

describe('NFR budgets (SYS-NFR-*)', () => {
  const budgets = JSON.parse(read('docs/nfr-budgets.json'));
  it('defines availability, latency, recovery, and capacity budgets', () => {
    expect(budgets.availability['SYS-NFR-001'].slo).toBe('99.9%');
    expect(budgets.latency['SYS-NFR-002'].apiP95Ms).toBeLessThanOrEqual(300);
    expect(budgets.recovery['SYS-NFR-007'].rtoMinutes).toBeLessThanOrEqual(60);
    expect(budgets.capacity['SYS-NFR-010'].mailboxesSupported).toBeGreaterThanOrEqual(100000);
  });
  it('requires observability + alerting + tested backups', () => {
    expect(budgets.observability['SYS-NFR-014'].tracing).toBe(true);
    expect(budgets.observability['SYS-NFR-015'].alertingConfigured).toBe(true);
    expect(budgets.backup['SYS-NFR-017'].restoreTestedQuarterly).toBe(true);
  });
});
