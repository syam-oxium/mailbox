import { promises as fs } from 'node:fs';
import { dirname } from 'node:path';
import type { DiskMonitor } from '../../ports/outbound/ports';

/**
 * Real free space on the volume backing the drive store, via statfs(2). This is the guard that
 * keeps Drive from ever filling the server: quotas are ledger math, but this reads the disk
 * itself. The probed path may not exist yet on first boot (stores create their directories
 * lazily), so we fall back to the nearest existing ancestor; if nothing can be probed we report
 * `null` and the admission check skips the disk gate rather than failing every upload.
 */
export class StatfsDiskMonitor implements DiskMonitor {
  constructor(private readonly path: string) {}

  async freeBytes(): Promise<number | null> {
    let probe = this.path;
    for (let depth = 0; depth < 20; depth += 1) {
      try {
        const stat = await fs.statfs(probe);
        return Number(stat.bavail) * Number(stat.bsize);
      } catch {
        const parent = dirname(probe);
        if (parent === probe) return null;
        probe = parent;
      }
    }
    return null;
  }
}
