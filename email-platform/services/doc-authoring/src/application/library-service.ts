import { NotFoundError, ValidationError } from '@email-platform/domain-core';
import { assertBlockDocument, type BlockDocument } from '../domain/blocks';
import { assertItemName, itemPreview, type LibraryItem } from '../domain/library-item';
import { normalizeEmail } from '../domain/recipients';
import type { Actor } from './authoring-service';
import type { Clock, IdGenerator, LibraryItemRepo } from '../ports/outbound/repositories';

export interface LibraryDeps {
  items: LibraryItemRepo;
  clock: Clock;
  ids: IdGenerator;
}

export interface LibraryItemInput {
  name: string;
  content: BlockDocument;
}

/** Per-owner cap so one account can't grow the shared store without bound. */
export const MAX_ITEMS_PER_OWNER = 200;

/**
 * SYS-DAU-008 — Content library application service. Owner-scoped like AuthoringService: every
 * read and write resolves the actor's normalized email, and an item another owner holds is
 * indistinguishable from a missing one (NotFoundError, never PermissionDenied — existence must
 * not leak across owners).
 */
export class LibraryService {
  constructor(private readonly deps: LibraryDeps) {}

  private owns(ownerId: string, actor: Actor): boolean {
    return actor.canManageAll === true || ownerId === normalizeEmail(actor.email);
  }

  async saveItem(actor: Actor, input: LibraryItemInput): Promise<LibraryItem> {
    const name = assertItemName(input.name);
    // Runtime shape check: a forged payload can't smuggle hostile blocks past the
    // TypeScript-only types (same boundary as AuthoringService.updateDocument).
    const content = assertBlockDocument(input.content);
    const ownerId = normalizeEmail(actor.email);
    const existing = await this.deps.items.listByOwner(ownerId);
    if (existing.length >= MAX_ITEMS_PER_OWNER) {
      throw new ValidationError(`the content library holds at most ${MAX_ITEMS_PER_OWNER} items`);
    }
    const now = this.deps.clock.now().toISOString();
    const item: LibraryItem = {
      id: this.deps.ids.next('lib'),
      ownerId,
      name,
      // Deep copy so later edits to the source document can never reach the stored item.
      content: structuredClone(content),
      preview: itemPreview(content),
      createdAt: now,
      updatedAt: now,
    };
    await this.deps.items.save(item);
    return item;
  }

  async listItems(actor: Actor): Promise<LibraryItem[]> {
    const all = await this.deps.items.listByOwner(normalizeEmail(actor.email));
    return [...all].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async getItem(actor: Actor, id: string): Promise<LibraryItem> {
    const item = await this.requireItem(id);
    if (!this.owns(item.ownerId, actor)) throw new NotFoundError('library item not found');
    return item;
  }

  async deleteItem(actor: Actor, id: string): Promise<void> {
    const item = await this.requireItem(id);
    if (!this.owns(item.ownerId, actor)) throw new NotFoundError('library item not found');
    await this.deps.items.delete(id);
  }

  private async requireItem(id: string): Promise<LibraryItem> {
    const item = await this.deps.items.get(id);
    if (!item) throw new NotFoundError(`library item ${id} not found`);
    return item;
  }
}
