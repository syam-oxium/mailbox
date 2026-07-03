import { readFileSync, writeFileSync } from 'node:fs';
import { parse, stringify } from 'yaml';
import { MATRIX_PATH, type RequirementEntry, type Status } from './lib/requirements.ts';

/**
 * Updates traceability statuses programmatically (used as each phase lands evidence).
 *
 * Usage:
 *   node tools/scripts/set-status.ts --status done \
 *     --evidence "services/mta/tests/unit/queue.test.ts,services/mta/src/domain/queue.ts" \
 *     SYS-MTA-001 SYS-MTA-005
 *   node tools/scripts/set-status.ts --status accepted_gap --note "No external IP here (UI-RISK-01)" SYS-REP-006
 */
interface MatrixFile {
  requirements: Record<string, RequirementEntry>;
}

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i !== -1 ? process.argv[i + 1] : undefined;
}

function main() {
  const status = (arg('status') ?? 'in_progress') as Status;
  const evidence = (arg('evidence') ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const note = arg('note');
  const ids = process.argv.slice(2).filter((a) => /^(SYS|UI)-/.test(a));

  if (ids.length === 0) {
    process.stderr.write('No requirement IDs supplied.\n');
    process.exit(1);
  }

  const matrix = parse(readFileSync(MATRIX_PATH, 'utf8')) as MatrixFile;
  for (const id of ids) {
    const entry = matrix.requirements[id];
    if (!entry) {
      process.stderr.write(`Unknown requirement id: ${id}\n`);
      process.exit(1);
    }
    entry.status = status;
    if (evidence.length > 0) entry.evidence = evidence;
    if (note !== undefined) entry.note = note;
  }

  const header =
    '# Requirements Traceability Matrix — the "promise".\n' +
    '# Source of truth for done-ness. Every SYS-* and UI-* ID from the two SRS docs appears here.\n' +
    '# status: planned | in_progress | done | accepted_gap\n' +
    '# A requirement may only be marked `done` if `evidence` lists existing test/proof files.\n' +
    '# Regenerate/merge new IDs with: pnpm tsx tools/scripts/generate-matrix.ts\n\n';
  writeFileSync(MATRIX_PATH, header + stringify(matrix));
  process.stdout.write(`Updated ${ids.length} requirement(s) -> ${status}\n`);
}

main();
