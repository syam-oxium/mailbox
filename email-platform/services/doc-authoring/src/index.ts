export * from './domain/blocks';
export * from './domain/variables';
export * from './domain/recipients';
export * from './domain/template';
export * from './domain/document';
export * from './domain/library-item';
export * from './domain/stamp-info';
export * from './domain/theme';
export * from './application/authoring-service';
export * from './application/library-service';
export type {
  AuthoredDocumentRepo,
  Clock,
  IdGenerator,
  LibraryItemRepo,
  PdfRenderer,
  RenderInput,
  TemplateRepo,
} from './ports/outbound/repositories';
export {
  InMemoryAuthoredDocumentRepo,
  InMemoryTemplateRepo,
  RandomIds,
  SequentialIds,
  StubPdfRenderer,
  SystemClock,
} from './adapters/outbound/in-memory';
export { FileAuthoredDocumentRepo, FileTemplateRepo } from './adapters/outbound/file-store';
export { FileLibraryItemRepo, InMemoryLibraryItemRepo } from './adapters/outbound/library-store';
export { PdfLibRenderer, prependPdf } from './adapters/outbound/pdf-lib-renderer';

import { AuthoringService, type AuthoringDeps } from './application/authoring-service';
import { LibraryService, type LibraryDeps } from './application/library-service';
import {
  InMemoryAuthoredDocumentRepo,
  InMemoryTemplateRepo,
  RandomIds,
  StubPdfRenderer,
  SystemClock,
} from './adapters/outbound/in-memory';
import { InMemoryLibraryItemRepo } from './adapters/outbound/library-store';

/** In-memory defaults for tests/demo; production overrides repos + renderer. */
export function createAuthoring(overrides: Partial<AuthoringDeps> = {}): {
  service: AuthoringService;
  deps: AuthoringDeps;
} {
  const deps: AuthoringDeps = {
    templates: overrides.templates ?? new InMemoryTemplateRepo(),
    documents: overrides.documents ?? new InMemoryAuthoredDocumentRepo(),
    clock: overrides.clock ?? new SystemClock(),
    ids: overrides.ids ?? new RandomIds(),
    renderer: overrides.renderer ?? new StubPdfRenderer(),
  };
  return { service: new AuthoringService(deps), deps };
}

/** In-memory defaults for tests/demo; production overrides the item repo. */
export function createLibrary(overrides: Partial<LibraryDeps> = {}): {
  service: LibraryService;
  deps: LibraryDeps;
} {
  const deps: LibraryDeps = {
    items: overrides.items ?? new InMemoryLibraryItemRepo(),
    clock: overrides.clock ?? new SystemClock(),
    ids: overrides.ids ?? new RandomIds(),
  };
  return { service: new LibraryService(deps), deps };
}
