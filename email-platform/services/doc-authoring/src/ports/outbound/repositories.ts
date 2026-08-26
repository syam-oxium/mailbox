import type { BlockDocument } from '../../domain/blocks';
import type { VariableDef, VariableValues } from '../../domain/variables';
import type { RecipientRole } from '../../domain/recipients';
import type { Template } from '../../domain/template';
import type { AuthoredDocument } from '../../domain/document';
import type { LibraryItem } from '../../domain/library-item';
import type { DocumentStampInfo } from '../../domain/stamp-info';
import type { DocumentTheme } from '../../domain/theme';

export interface Clock {
  now(): Date;
}

export interface IdGenerator {
  next(prefix: string): string;
}

export interface TemplateRepo {
  save(template: Template): Promise<void>;
  get(id: string): Promise<Template | null>;
  listByOwner(ownerId: string): Promise<Template[]>;
  delete(id: string): Promise<void>;
}

export interface AuthoredDocumentRepo {
  save(doc: AuthoredDocument): Promise<void>;
  get(id: string): Promise<AuthoredDocument | null>;
  listByOwner(ownerId: string): Promise<AuthoredDocument[]>;
  delete(id: string): Promise<void>;
}

export interface LibraryItemRepo {
  save(item: LibraryItem): Promise<void>;
  get(id: string): Promise<LibraryItem | null>;
  listByOwner(ownerId: string): Promise<LibraryItem[]>;
  delete(id: string): Promise<void>;
}

export interface RenderInput {
  title: string;
  content: BlockDocument;
  variables: VariableDef[];
  variableValues: VariableValues;
  roles: RecipientRole[];
  /** When present, the renderer opens the PDF with the e-stamp certificate page. */
  stamp?: DocumentStampInfo | null;
  /** Style bundle; null/absent renders with the default theme. */
  theme?: DocumentTheme | null;
}

/** Renders a block document to PDF bytes (browserless). Implemented in adapters only. */
export interface PdfRenderer {
  render(input: RenderInput): Promise<Uint8Array>;
}
