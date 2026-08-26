import { NotFoundError, PermissionDeniedError, ValidationError } from '@email-platform/domain-core';
import { allFields, assertBlockDocument, type BlockDocument } from '../domain/blocks';
import { assertTitle, assertUniqueVariables, type Template } from '../domain/template';
import type { AuthoredDocument } from '../domain/document';
import {
  normalizeEmail,
  roleColorFor,
  type RecipientBinding,
  type RecipientRole,
} from '../domain/recipients';
import type { VariableDef, VariableValues } from '../domain/variables';
import { assertStampInfo, type DocumentStampInfo } from '../domain/stamp-info';
import { assertTheme, type DocumentTheme } from '../domain/theme';
import type {
  AuthoredDocumentRepo,
  Clock,
  IdGenerator,
  PdfRenderer,
  RenderInput,
  TemplateRepo,
} from '../ports/outbound/repositories';

export interface AuthoringDeps {
  templates: TemplateRepo;
  documents: AuthoredDocumentRepo;
  clock: Clock;
  ids: IdGenerator;
  renderer: PdfRenderer;
}

export interface Actor {
  email: string;
  canManageAll?: boolean;
}

export interface TemplateInput {
  title: string;
  category?: string;
  content?: BlockDocument;
  variables?: VariableDef[];
  roles?: RecipientRole[];
  theme?: DocumentTheme | null;
}

export interface ContentPatch {
  title?: string;
  content?: BlockDocument;
  variables?: VariableDef[];
  roles?: RecipientRole[];
  variableValues?: VariableValues;
  bindings?: RecipientBinding[];
  /** e-Stamp snapshot; explicit null detaches the stamp. */
  stamp?: DocumentStampInfo | null;
  /** Style bundle; explicit null reverts to the default theme. */
  theme?: DocumentTheme | null;
}

/** Two default roles so a fresh document can place fields immediately. */
function defaultRoles(ids: IdGenerator): RecipientRole[] {
  return [
    { id: ids.next('role'), name: 'Client', color: roleColorFor(0) },
    { id: ids.next('role'), name: 'Sender', color: roleColorFor(1) },
  ];
}

export class AuthoringService {
  constructor(private readonly deps: AuthoringDeps) {}

  private owns(ownerId: string, actor: Actor): boolean {
    return actor.canManageAll === true || ownerId === normalizeEmail(actor.email);
  }

  // ── Templates ──────────────────────────────────────────────────────────────

  async createTemplate(actor: Actor, input: TemplateInput): Promise<Template> {
    const title = assertTitle(input.title);
    const variables = input.variables ?? [];
    assertUniqueVariables(variables);
    const now = this.deps.clock.now().toISOString();
    const template: Template = {
      id: this.deps.ids.next('tpl'),
      title,
      ownerId: normalizeEmail(actor.email),
      category: input.category?.trim() || 'General',
      content: input.content ? assertBlockDocument(input.content) : [],
      variables,
      roles: input.roles ?? defaultRoles(this.deps.ids),
      theme: input.theme ? assertTheme(input.theme) : null,
      createdAt: now,
      updatedAt: now,
    };
    await this.deps.templates.save(template);
    return template;
  }

  async updateTemplate(actor: Actor, id: string, patch: ContentPatch): Promise<Template> {
    const template = await this.requireTemplate(id);
    if (!this.owns(template.ownerId, actor)) {
      throw new PermissionDeniedError('you cannot edit this template');
    }
    if (patch.variables) assertUniqueVariables(patch.variables);
    const updated: Template = {
      ...template,
      title: patch.title !== undefined ? assertTitle(patch.title) : template.title,
      content: patch.content ? assertBlockDocument(patch.content) : template.content,
      variables: patch.variables ?? template.variables,
      roles: patch.roles ?? template.roles,
      theme:
        patch.theme !== undefined
          ? patch.theme === null
            ? null
            : assertTheme(patch.theme)
          : (template.theme ?? null),
      updatedAt: this.deps.clock.now().toISOString(),
    };
    await this.deps.templates.save(updated);
    return updated;
  }

  async listTemplates(actor: Actor): Promise<Template[]> {
    const all = await this.deps.templates.listByOwner(normalizeEmail(actor.email));
    return [...all].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async getTemplate(actor: Actor, id: string): Promise<Template> {
    const template = await this.requireTemplate(id);
    if (!this.owns(template.ownerId, actor)) throw new NotFoundError('template not found');
    return template;
  }

  async deleteTemplate(actor: Actor, id: string): Promise<void> {
    const template = await this.requireTemplate(id);
    if (!this.owns(template.ownerId, actor)) {
      throw new PermissionDeniedError('you cannot delete this template');
    }
    await this.deps.templates.delete(id);
  }

  /** Persist an authored document's current content as a new reusable template. */
  async saveAsTemplate(actor: Actor, documentId: string, title?: string): Promise<Template> {
    const doc = await this.requireDocument(documentId);
    if (!this.owns(doc.ownerId, actor)) throw new NotFoundError('document not found');
    return this.createTemplate(actor, {
      title: title?.trim() || doc.title,
      content: doc.content,
      variables: doc.variables,
      roles: doc.roles,
      theme: doc.theme,
    });
  }

  // ── Authored documents ───────────────────────────────────────────────────────

  async createBlank(actor: Actor, title: string): Promise<AuthoredDocument> {
    return this.persistNewDocument(actor, {
      title: assertTitle(title),
      templateId: null,
      content: [],
      variables: [],
      roles: defaultRoles(this.deps.ids),
      theme: null,
    });
  }

  async createFromTemplate(actor: Actor, templateId: string): Promise<AuthoredDocument> {
    const template = await this.requireTemplate(templateId);
    if (!this.owns(template.ownerId, actor)) throw new NotFoundError('template not found');
    // Deep copy so edits to the document never touch the template (structuredClone keeps it pure).
    return this.persistNewDocument(actor, {
      title: template.title,
      templateId: template.id,
      content: structuredClone(template.content),
      variables: structuredClone(template.variables),
      roles: structuredClone(template.roles),
      theme: template.theme ? structuredClone(template.theme) : null,
    });
  }

  private async persistNewDocument(
    actor: Actor,
    seed: Pick<
      AuthoredDocument,
      'title' | 'templateId' | 'content' | 'variables' | 'roles' | 'theme'
    >,
  ): Promise<AuthoredDocument> {
    const now = this.deps.clock.now().toISOString();
    const doc: AuthoredDocument = {
      id: this.deps.ids.next('adoc'),
      ownerId: normalizeEmail(actor.email),
      variableValues: {},
      bindings: [],
      stamp: null,
      status: 'draft',
      signingDocumentId: null,
      createdAt: now,
      updatedAt: now,
      ...seed,
    };
    await this.deps.documents.save(doc);
    return doc;
  }

  async updateDocument(actor: Actor, id: string, patch: ContentPatch): Promise<AuthoredDocument> {
    const doc = await this.requireDocument(id);
    if (!this.owns(doc.ownerId, actor))
      throw new PermissionDeniedError('you cannot edit this document');
    if (doc.status === 'sent') throw new ValidationError('a sent document can no longer be edited');
    if (patch.variables) assertUniqueVariables(patch.variables);
    const updated: AuthoredDocument = {
      ...doc,
      title: patch.title !== undefined ? assertTitle(patch.title) : doc.title,
      // Runtime shape check: a forged patch can't smuggle nested sections, absurd fan-outs or
      // hostile style values past the TypeScript-only types (SYS-DAU-001).
      content: patch.content ? assertBlockDocument(patch.content) : doc.content,
      variables: patch.variables ?? doc.variables,
      roles: patch.roles ?? doc.roles,
      variableValues: patch.variableValues ?? doc.variableValues,
      bindings: patch.bindings ? this.cleanBindings(patch.bindings) : doc.bindings,
      stamp:
        patch.stamp !== undefined
          ? patch.stamp === null
            ? null
            : assertStampInfo(patch.stamp)
          : (doc.stamp ?? null),
      theme:
        patch.theme !== undefined
          ? patch.theme === null
            ? null
            : assertTheme(patch.theme)
          : (doc.theme ?? null),
      updatedAt: this.deps.clock.now().toISOString(),
    };
    await this.deps.documents.save(updated);
    return updated;
  }

  private cleanBindings(bindings: RecipientBinding[]): RecipientBinding[] {
    return bindings
      .map((b) => ({ ...b, email: normalizeEmail(b.email), name: b.name?.trim() || undefined }))
      .filter((b) => b.email.length > 0);
  }

  async listDocuments(actor: Actor): Promise<AuthoredDocument[]> {
    const all = await this.deps.documents.listByOwner(normalizeEmail(actor.email));
    return [...all].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async getDocument(actor: Actor, id: string): Promise<AuthoredDocument> {
    const doc = await this.requireDocument(id);
    if (!this.owns(doc.ownerId, actor)) throw new NotFoundError('document not found');
    return doc;
  }

  async deleteDocument(actor: Actor, id: string): Promise<void> {
    const doc = await this.requireDocument(id);
    if (!this.owns(doc.ownerId, actor))
      throw new PermissionDeniedError('you cannot delete this document');
    await this.deps.documents.delete(id);
  }

  // ── Rendering ────────────────────────────────────────────────────────────────

  /** Render the document (variables substituted) to PDF bytes. */
  async renderPdf(actor: Actor, id: string): Promise<{ bytes: Uint8Array; title: string }> {
    const doc = await this.getDocument(actor, id);
    if (doc.content.length === 0) throw new ValidationError('the document is empty');
    const input: RenderInput = {
      title: doc.title,
      content: doc.content,
      variables: doc.variables,
      variableValues: doc.variableValues,
      roles: doc.roles,
      stamp: doc.stamp ?? null,
      theme: doc.theme ?? null,
    };
    return { bytes: await this.deps.renderer.render(input), title: doc.title };
  }

  /**
   * Mark a document sent and record the services/documents id its PDF became. The app layer does
   * the render → createDocument → createSignatureRequest wiring (cross-service composition is not
   * allowed inside a service), then calls this to close the loop.
   */
  async markSent(actor: Actor, id: string, signingDocumentId: string): Promise<AuthoredDocument> {
    const doc = await this.requireDocument(id);
    if (!this.owns(doc.ownerId, actor))
      throw new PermissionDeniedError('you cannot send this document');
    const updated: AuthoredDocument = {
      ...doc,
      status: 'sent',
      signingDocumentId,
      updatedAt: this.deps.clock.now().toISOString(),
    };
    await this.deps.documents.save(updated);
    return updated;
  }

  /** Ordered signers for the roles that own ≥1 field and have a bound email (envelope order). */
  signersFor(doc: AuthoredDocument): RecipientBinding[] {
    const roleIdsWithFields = new Set(allFields(doc.content).map((f) => f.roleId));
    const out: RecipientBinding[] = [];
    for (const role of doc.roles) {
      if (!roleIdsWithFields.has(role.id)) continue;
      const binding = doc.bindings.find((b) => b.roleId === role.id);
      if (binding && normalizeEmail(binding.email).includes('@')) {
        out.push({ ...binding, email: normalizeEmail(binding.email) });
      }
    }
    return out;
  }

  private async requireTemplate(id: string): Promise<Template> {
    const template = await this.deps.templates.get(id);
    if (!template) throw new NotFoundError(`template ${id} not found`);
    return template;
  }

  private async requireDocument(id: string): Promise<AuthoredDocument> {
    const doc = await this.deps.documents.get(id);
    if (!doc) throw new NotFoundError(`document ${id} not found`);
    return doc;
  }
}
