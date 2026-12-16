import { promises as fs, readFileSync, statSync } from 'node:fs';
import { dirname } from 'node:path';
import {
  parseSavedWhatsAppCredentials,
  type SavedWhatsAppCredentials,
} from '../../domain/whatsapp-settings';
import type { WhatsAppSettingsStore } from '../../ports/outbound/settings';

/** Demo/test store — saved credentials live for the process lifetime only. */
export class InMemoryWhatsAppSettingsStore implements WhatsAppSettingsStore {
  private saved: SavedWhatsAppCredentials = {};

  load(): SavedWhatsAppCredentials {
    return { ...this.saved };
  }

  save(next: SavedWhatsAppCredentials): Promise<void> {
    this.saved = { ...next };
    return Promise.resolve();
  }
}

/**
 * Durable single-object JSON store for the saved WhatsApp credentials, written 0600 (it holds
 * an access token). Reads are synchronous with an mtime cache — the settings blob is four short
 * strings and `configured` checks happen in render paths — and re-hydrate when another process
 * writes the file. Writes are serialized and atomic (temp + rename), mirroring the CRM repo.
 */
export class FileWhatsAppSettingsStore implements WhatsAppSettingsStore {
  private cache: SavedWhatsAppCredentials | null = null;
  private mtimeMs = -1;
  private writeChain: Promise<void> = Promise.resolve();

  constructor(private readonly filePath: string) {}

  load(): SavedWhatsAppCredentials {
    let stat: ReturnType<typeof statSync>;
    try {
      stat = statSync(this.filePath);
    } catch (err: unknown) {
      if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') {
        // Fresh install — nothing saved yet is a real, valid state.
        this.cache = this.cache ?? {};
        return { ...this.cache };
      }
      // Any OTHER failure (EACCES, EIO, …) must not silently drop saved credentials — fail loud.
      throw err;
    }
    if (!this.cache || stat.mtimeMs !== this.mtimeMs) {
      this.cache = parseSavedWhatsAppCredentials(this.parse(readFileSync(this.filePath, 'utf8')));
      this.mtimeMs = stat.mtimeMs;
    }
    return { ...this.cache };
  }

  /**
   * Unparseable JSON counts as "nothing saved": env fallback keeps working and an admin can repair
   * the file by saving again. The parse error is not logged — its message quotes file contents.
   */
  private parse(text: string): unknown {
    try {
      return JSON.parse(text);
    } catch {
      console.error('[crm] WhatsApp settings file is not valid JSON; ignoring saved credentials');
      return {};
    }
  }

  save(next: SavedWhatsAppCredentials): Promise<void> {
    const snapshot = { ...next };
    const write = this.writeChain.then(async () => {
      await fs.mkdir(dirname(this.filePath), { recursive: true });
      const tmp = `${this.filePath}.tmp`;
      await fs.writeFile(tmp, JSON.stringify(snapshot, null, 2), { mode: 0o600 });
      await fs.rename(tmp, this.filePath);
      this.cache = snapshot;
      this.mtimeMs = statSync(this.filePath).mtimeMs;
    });
    // The caller sees this write's failure; the chain must not, or every later save would reject.
    this.writeChain = write.catch(() => undefined);
    return write;
  }
}
