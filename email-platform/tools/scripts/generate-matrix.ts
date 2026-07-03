import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { parse, stringify } from 'yaml';
import { MATRIX_PATH, extractIds, moduleForId, type RequirementEntry } from './lib/requirements.ts';

/**
 * Generates (or merges into) the traceability matrix from the authoritative spec IDs. Existing
 * statuses/evidence are preserved; only newly-discovered IDs are added as `planned`. This keeps
 * the matrix complete (the "promise") without clobbering recorded progress.
 */
interface MatrixFile {
  requirements: Record<string, RequirementEntry>;
}

function main() {
  const ids = extractIds();
  let existing: MatrixFile = { requirements: {} };
  if (existsSync(MATRIX_PATH)) {
    existing = (parse(readFileSync(MATRIX_PATH, 'utf8')) as MatrixFile) ?? {
      requirements: {},
    };
    existing.requirements ??= {};
  }

  const requirements: Record<string, RequirementEntry> = {};
  for (const id of ids) {
    requirements[id] = existing.requirements[id] ?? {
      module: moduleForId(id),
      status: 'planned',
      evidence: [],
    };
    // keep module mapping current even for existing entries
    requirements[id].module = existing.requirements[id]?.module ?? moduleForId(id);
  }

  const out: MatrixFile = { requirements };
  const header =
    '# Requirements Traceability Matrix — the "promise".\n' +
    '# Source of truth for done-ness. Every SYS-* and UI-* ID from the two SRS docs appears here.\n' +
    '# status: planned | in_progress | done | accepted_gap\n' +
    '# A requirement may only be marked `done` if `evidence` lists existing test/proof files.\n' +
    '# Regenerate/merge new IDs with: pnpm tsx tools/scripts/generate-matrix.ts\n\n';
  writeFileSync(MATRIX_PATH, header + stringify(out));
  process.stdout.write(`Wrote ${ids.length} requirements to ${MATRIX_PATH}\n`);
}

main();
