import { app } from 'electron';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  CONFIG_FILE_NAME,
  DEFAULT_CONFIG,
  parseConfig,
  withConfig,
  type DesktopConfig,
} from '../../shared/config';

/**
 * The on-disk settings file, held in memory and written back atomically.
 *
 * Atomic because the app writes on every window move and on quit: a crash mid-write would otherwise
 * leave a truncated JSON file and reset the user's server address. Writing to a temp file and
 * renaming makes the swap all-or-nothing on both APFS and NTFS.
 *
 * Reads never throw — a missing or corrupt file yields defaults, because failing to start is a far
 * worse outcome than losing a window position.
 */
export class ConfigStore {
  #config: DesktopConfig;
  readonly #file: string;
  readonly #firstRun: boolean;
  readonly #listeners = new Set<(config: DesktopConfig) => void>();

  constructor(directory: string = app.getPath('userData')) {
    this.#file = path.join(directory, CONFIG_FILE_NAME);
    this.#firstRun = !existsSync(this.#file);
    this.#config = this.#read();
  }

  /**
   * True when no settings file existed at startup — i.e. this is a fresh install.
   *
   * Distinguishing "the user has never chosen a server" from "the user chose the default" is the
   * whole reason this exists: only the former should be silently repointed by the first-run probe.
   */
  get isFirstRun(): boolean {
    return this.#firstRun;
  }

  /** The current settings. Callers get the stored object; it is replaced, never mutated. */
  get current(): DesktopConfig {
    return this.#config;
  }

  /** Apply a patch, persist, and notify listeners. Returns the new config. */
  update(patch: Partial<DesktopConfig>): DesktopConfig {
    const next = withConfig(this.#config, patch);
    this.#config = next;
    this.#write(next);
    for (const listener of this.#listeners) listener(next);
    return next;
  }

  /** Subscribe to changes; returns an unsubscribe function. */
  subscribe(listener: (config: DesktopConfig) => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  #read(): DesktopConfig {
    try {
      return parseConfig(JSON.parse(readFileSync(this.#file, 'utf8')));
    } catch {
      return DEFAULT_CONFIG;
    }
  }

  #write(config: DesktopConfig): void {
    const temp = `${this.#file}.tmp`;
    try {
      mkdirSync(path.dirname(this.#file), { recursive: true });
      writeFileSync(temp, `${JSON.stringify(config, null, 2)}\n`, 'utf8');
      renameSync(temp, this.#file);
    } catch (error) {
      // A read-only or full disk must not take the app down; the user simply loses persistence.
      console.error('[threadbox] could not persist settings:', error);
    }
  }
}
