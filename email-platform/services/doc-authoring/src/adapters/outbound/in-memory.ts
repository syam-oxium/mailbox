import { randomUUID } from 'node:crypto';
import type { Template } from '../../domain/template';
import type { AuthoredDocument } from '../../domain/document';
import type {
  AuthoredDocumentRepo,
  Clock,
  IdGenerator,
  PdfRenderer,
  RenderInput,
  TemplateRepo,
} from '../../ports/outbound/repositories';

export class SystemClock implements Clock {
  now(): Date {
    return new Date();
  }
}

/** Collision-resistant ids for production (never SequentialIds for a durable store). */
export class RandomIds implements IdGenerator {
  next(prefix: string): string {
    return `${prefix}-${randomUUID()}`;
  }
}

/** Deterministic ids for tests. */
export class SequentialIds implements IdGenerator {
  private counters = new Map<string, number>();
  next(prefix: string): string {
    const n = (this.counters.get(prefix) ?? 0) + 1;
    this.counters.set(prefix, n);
    return `${prefix}-${n}`;
  }
}

export class InMemoryTemplateRepo implements TemplateRepo {
  private items = new Map<string, Template>();
  async save(template: Template): Promise<void> {
    this.items.set(template.id, template);
  }
  async get(id: string): Promise<Template | null> {
    return this.items.get(id) ?? null;
  }
  async listByOwner(ownerId: string): Promise<Template[]> {
    return [...this.items.values()].filter((t) => t.ownerId === ownerId);
  }
  async delete(id: string): Promise<void> {
    this.items.delete(id);
  }
}

export class InMemoryAuthoredDocumentRepo implements AuthoredDocumentRepo {
  private items = new Map<string, AuthoredDocument>();
  async save(doc: AuthoredDocument): Promise<void> {
    this.items.set(doc.id, doc);
  }
  async get(id: string): Promise<AuthoredDocument | null> {
    return this.items.get(id) ?? null;
  }
  async listByOwner(ownerId: string): Promise<AuthoredDocument[]> {
    return [...this.items.values()].filter((d) => d.ownerId === ownerId);
  }
  async delete(id: string): Promise<void> {
    this.items.delete(id);
  }
}

/** The smallest well-formed PDF — lets service/flow tests run without the real renderer. */
const STUB_PDF = new TextEncoder().encode(
  '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n' +
    '2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n' +
    '3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]>>endobj\n' +
    'trailer<</Root 1 0 R>>\n%%EOF',
);

/** Records the last render input and returns a fixed valid PDF. Tests assert on the input. */
export class StubPdfRenderer implements PdfRenderer {
  last: RenderInput | null = null;
  async render(input: RenderInput): Promise<Uint8Array> {
    this.last = input;
    return STUB_PDF;
  }
}
