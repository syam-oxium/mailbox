import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parse } from 'yaml';
import {
  MATRIX_PATH,
  REPO_ROOT,
  extractIds,
  type RequirementEntry,
  type Status,
} from './lib/requirements.ts';

/**
 * The "promise" gate (Doc-1 §12.6 no-silent-failures; Doc-2 §10/§15 Definition of Done).
 *
 * Fails the build when:
 *   1. A spec ID (SYS or UI) is missing from the matrix (the matrix must stay complete).
 *   2. The matrix references an ID that no longer exists in the specs (stale entry).
 *   3. A requirement marked `done` has no evidence, or its evidence files do not exist.
 *
 * It always prints a status summary so a session can be judged against the promise before ending.
 */
interface MatrixFile {
  requirements: Record<string, RequirementEntry>;
}

const VALID_STATUS: Status[] = ['planned', 'in_progress', 'done', 'accepted_gap'];

function main() {
  const specIds = new Set(extractIds());
  if (!existsSync(MATRIX_PATH)) {
    fail([`Matrix file not found at ${MATRIX_PATH}. Run: pnpm traceability:generate`]);
  }
  const matrix = (parse(readFileSync(MATRIX_PATH, 'utf8')) as MatrixFile) ?? {
    requirements: {},
  };
  const reqs = matrix.requirements ?? {};
  const matrixIds = new Set(Object.keys(reqs));

  const errors: string[] = [];

  for (const id of specIds) {
    if (!matrixIds.has(id)) errors.push(`Missing from matrix: ${id} (present in a spec doc).`);
  }
  for (const id of matrixIds) {
    if (!specIds.has(id)) errors.push(`Stale matrix entry: ${id} (not found in any spec doc).`);
  }

  const counts: Record<Status, number> = {
    planned: 0,
    in_progress: 0,
    done: 0,
    accepted_gap: 0,
  };

  for (const [id, entry] of Object.entries(reqs)) {
    if (!VALID_STATUS.includes(entry.status)) {
      errors.push(`Invalid status "${entry.status}" for ${id}.`);
      continue;
    }
    counts[entry.status]++;

    if (entry.status === 'done') {
      const evidence = entry.evidence ?? [];
      if (evidence.length === 0) {
        errors.push(`${id} is marked done but lists no evidence.`);
      }
      for (const ev of evidence) {
        if (!existsSync(resolve(REPO_ROOT, ev))) {
          errors.push(`${id} evidence file does not exist: ${ev}`);
        }
      }
    }
    if (entry.status === 'accepted_gap' && !entry.note) {
      errors.push(`${id} is an accepted_gap but has no note explaining the accepted risk.`);
    }
  }

  printSummary(specIds.size, counts);

  if (errors.length > 0) fail(errors);
  process.stdout.write(
    '\nTraceability check passed: matrix is complete and all `done` items are evidenced.\n',
  );
}

function printSummary(total: number, counts: Record<Status, number>) {
  const done = counts.done + counts.accepted_gap;
  const pct = total === 0 ? 0 : Math.round((done / total) * 100);
  process.stdout.write('\n=== Requirements Traceability Summary ===\n');
  process.stdout.write(`  Total requirements : ${total}\n`);
  process.stdout.write(`  done               : ${counts.done}\n`);
  process.stdout.write(`  accepted_gap       : ${counts.accepted_gap}\n`);
  process.stdout.write(`  in_progress        : ${counts.in_progress}\n`);
  process.stdout.write(`  planned            : ${counts.planned}\n`);
  process.stdout.write(`  completion         : ${pct}% (done + accepted_gap)\n`);
}

function fail(errors: string[]): never {
  process.stderr.write('\nTraceability check FAILED:\n');
  for (const e of errors) process.stderr.write(`  - ${e}\n`);
  process.exit(1);
}

main();
