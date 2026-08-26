export * from './domain/blocks';
export * from './domain/variables';
export * from './domain/recipients';
export * from './domain/template';
export * from './domain/document';
export * from './domain/stamp-info';
export * from './domain/theme';
export * from './application/authoring-service';
export type {
  AuthoredDocumentRepo,
  Clock,
  IdGenerator,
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
export { PdfLibRenderer, prependPdf } from './adapters/outbound/pdf-lib-renderer';

import { AuthoringService, type AuthoringDeps } from './application/authoring-service';
import {
  InMemoryAuthoredDocumentRepo,
  InMemoryTemplateRepo,
  RandomIds,
  StubPdfRenderer,
  SystemClock,
} from './adapters/outbound/in-memory';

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
