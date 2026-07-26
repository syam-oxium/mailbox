'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  Textarea,
  cn,
} from '@email-platform/ui';
import {
  ArrowLeft,
  Calendar,
  CheckSquare,
  Columns2,
  Columns3,
  FileSignature,
  Heading,
  Image as ImageIcon,
  Minus,
  PenLine,
  Plus,
  Send,
  SeparatorHorizontal,
  Square,
  Stamp,
  Table as TableIcon,
  Type,
} from 'lucide-react';
import {
  updateRunsById,
  type Block,
  type FieldType,
} from '@email-platform/doc-authoring/domain/blocks';
import { parseEditableText } from '@email-platform/doc-authoring/domain/variables';
import type {
  RecipientBinding,
  RecipientRole,
} from '@email-platform/doc-authoring/domain/recipients';
import type { VariableDef, VariableValues } from '@email-platform/doc-authoring/domain/variables';
import type { DocumentStampInfo } from '@email-platform/doc-authoring/domain/stamp-info';
import { BlockEditor, fieldTypeLabel, newBlock, newSection } from './block-editors';
import { saveAsTemplate, saveDocument, type SaveDocumentPatch } from '../../authoring-actions';

const ROLE_COLORS = ['#2563eb', '#d97706', '#059669', '#7c3aed', '#db2777', '#0891b2'];

const BLOCK_MENU: { kind: Block['type']; label: string; icon: typeof Type }[] = [
  { kind: 'text', label: 'Text', icon: Type },
  { kind: 'heading', label: 'Heading', icon: Heading },
  { kind: 'image', label: 'Image', icon: ImageIcon },
  { kind: 'table', label: 'Table', icon: TableIcon },
  { kind: 'divider', label: 'Divider', icon: Minus },
  { kind: 'page-break', label: 'Page break', icon: SeparatorHorizontal },
];

const FIELD_MENU: { type: FieldType; icon: typeof PenLine }[] = [
  { type: 'signature', icon: FileSignature },
  { type: 'initials', icon: PenLine },
  { type: 'text', icon: Type },
  { type: 'date', icon: Calendar },
  { type: 'checkbox', icon: CheckSquare },
];

/** Layout containers: a colored box, or side-by-side columns (SectionBlock). */
const LAYOUT_MENU: { cols: 1 | 2 | 3; label: string; icon: typeof Type }[] = [
  { cols: 1, label: 'Box', icon: Square },
  { cols: 2, label: '2 columns', icon: Columns2 },
  { cols: 3, label: '3 columns', icon: Columns3 },
];

export interface DocumentEditorProps {
  id: string;
  title: string;
  status: 'draft' | 'sent';
  signingDocumentId: string | null;
  content: Block[];
  variables: VariableDef[];
  variableValues: VariableValues;
  roles: RecipientRole[];
  bindings: RecipientBinding[];
  stamp: DocumentStampInfo | null;
}

type SaveState = 'idle' | 'saving' | 'saved' | 'error';

export function DocumentEditor(props: DocumentEditorProps) {
  const router = useRouter();
  const readOnly = props.status === 'sent';

  const [title, setTitle] = useState(props.title);
  const [content, setContent] = useState<Block[]>(props.content);
  const [variables, setVariables] = useState<VariableDef[]>(props.variables);
  const [variableValues, setVariableValues] = useState<VariableValues>(props.variableValues);
  const [roles, setRoles] = useState<RecipientRole[]>(props.roles);
  const [bindings, setBindings] = useState<RecipientBinding[]>(props.bindings);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [fieldRoleId, setFieldRoleId] = useState<string>(props.roles[0]?.id ?? '');
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [sendOpen, setSendOpen] = useState(false);
  const [sendMessage, setSendMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The last-focused editable textarea + its block id. Only the id is kept — insert-variable
  // resolves it against CURRENT content (updateRunsById), so edits made after focus (adding
  // section children, style changes, heading level) are never clobbered by a stale snapshot.
  const focusedRef = useRef<{ el: HTMLTextAreaElement; blockId: string } | null>(null);
  const firstRender = useRef(true);

  const patch = useCallback(
    (): SaveDocumentPatch => ({ title, content, variables, roles, variableValues, bindings }),
    [title, content, variables, roles, variableValues, bindings],
  );

  // Debounced autosave whenever any part of the document changes. Suspended while a send is in
  // flight — the send route persists the same patch itself, and a debounce timer firing mid-send
  // would race the document's draft→sent transition and surface a spurious "can no longer be
  // edited" error for a send that succeeded.
  useEffect(() => {
    if (readOnly || sending) return;
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    setSaveState('saving');
    const handle = setTimeout(async () => {
      const result = await saveDocument(props.id, patch());
      setSaveState(result.ok ? 'saved' : 'error');
      if (!result.ok) setError(result.message ?? 'Save failed.');
    }, 700);
    return () => clearTimeout(handle);
  }, [patch, props.id, readOnly, sending]);

  // ── block ops ──────────────────────────────────────────────────────────────
  const addBlock = (block: Block) => {
    setContent((prev) => {
      let at = prev.length;
      if (selectedId) {
        const top = prev.findIndex((b) => b.id === selectedId);
        if (top >= 0) {
          at = top + 1;
        } else {
          // The selection may be a child inside a section column — insert after that section,
          // not at the top of the document (findIndex -1 would make `at` 0).
          const host = prev.findIndex(
            (b) =>
              b.type === 'section' && b.columns.some((col) => col.some((c) => c.id === selectedId)),
          );
          if (host >= 0) at = host + 1;
        }
      }
      return [...prev.slice(0, at), block, ...prev.slice(at)];
    });
    setSelectedId(block.id);
  };
  const changeBlock = (id: string, next: Block) =>
    setContent((prev) => prev.map((b) => (b.id === id ? next : b)));
  const removeBlock = (id: string) => setContent((prev) => prev.filter((b) => b.id !== id));
  const moveBlock = (id: string, dir: -1 | 1) =>
    setContent((prev) => {
      const from = prev.findIndex((b) => b.id === id);
      const to = from + dir;
      if (from < 0 || to < 0 || to >= prev.length) return prev;
      const copy = [...prev];
      const [m] = copy.splice(from, 1);
      copy.splice(to, 0, m!);
      return copy;
    });

  const insertVariable = (name: string) => {
    const f = focusedRef.current;
    if (!f) return;
    const pos = f.el.selectionStart ?? f.el.value.length;
    const nextText = `${f.el.value.slice(0, pos)}{{${name}}}${f.el.value.slice(pos)}`;
    // Resolve the block id against the LATEST content — works for blocks nested inside section
    // columns, and no-ops harmlessly if the block was deleted since focus.
    setContent((prev) => updateRunsById(prev, f.blockId, parseEditableText(nextText)));
  };

  // ── variables / roles ────────────────────────────────────────────────────────
  const addVariable = () => {
    let n = variables.length + 1;
    let name = `Variable.${n}`;
    while (variables.some((v) => v.name === name)) name = `Variable.${++n}`;
    setVariables((prev) => [...prev, { name, label: name }]);
  };
  const addRole = () =>
    setRoles((prev) => [
      ...prev,
      {
        id: `role-${crypto.randomUUID()}`,
        name: `Recipient ${prev.length + 1}`,
        color: ROLE_COLORS[prev.length % ROLE_COLORS.length]!,
      },
    ]);
  const setBinding = (roleId: string, key: 'email' | 'name', value: string) =>
    setBindings((prev) => {
      const existing = prev.find((b) => b.roleId === roleId);
      if (existing) return prev.map((b) => (b.roleId === roleId ? { ...b, [key]: value } : b));
      return [...prev, { roleId, email: '', [key]: value } as RecipientBinding];
    });
  const bindingOf = (roleId: string) => bindings.find((b) => b.roleId === roleId);

  // ── send / save-as-template ──────────────────────────────────────────────────
  const doSend = async () => {
    setSending(true);
    setError(null);
    try {
      // Route handler (nodejs runtime): saves the latest state, renders the blocks to a PDF, and
      // opens the e-sign request — keeping the large block JSON off the Server-Action transport.
      const res = await fetch(`/api/documents/authoring/${props.id}/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ patch: patch(), message: sendMessage }),
      });
      const result = (await res.json()) as {
        ok?: boolean;
        signingDocumentId?: string;
        error?: string;
      };
      if (!res.ok || !result.ok) {
        setError(result.error ?? 'Send failed.');
        return;
      }
      setSendOpen(false);
      if (result.signingDocumentId) router.push(`/mail/documents/${result.signingDocumentId}`);
    } catch {
      setError('Network error while sending.');
    } finally {
      setSending(false);
    }
  };

  const doSaveTemplate = async () => {
    const name = window.prompt('Template name', title);
    if (name === null) return;
    const result = await saveAsTemplate(props.id, name);
    setSaveState(result.ok ? 'saved' : 'error');
    if (!result.ok) setError(result.message ?? 'Could not save the template.');
  };

  return (
    <div className="flex h-full flex-col bg-muted/30">
      <header className="flex items-center gap-3 border-b border-border bg-card px-4 py-2">
        <Button asChild variant="ghost" size="icon-sm" aria-label="Back to documents">
          <Link href="/mail/documents/templates">
            <ArrowLeft className="size-4" aria-hidden="true" />
          </Link>
        </Button>
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          disabled={readOnly}
          aria-label="Document title"
          className="min-w-0 flex-1 bg-transparent text-base font-semibold outline-none"
        />
        <SaveIndicator state={saveState} readOnly={readOnly} />
        {readOnly ? (
          <Badge variant="secondary">Sent</Badge>
        ) : (
          <>
            <Button variant="outline" size="sm" onClick={doSaveTemplate}>
              Save as template
            </Button>
            <Button size="sm" onClick={() => setSendOpen(true)}>
              <Send className="mr-1.5 size-4" aria-hidden="true" />
              Send for signature
            </Button>
          </>
        )}
      </header>

      {error && (
        <p role="alert" className="bg-destructive/10 px-4 py-1.5 text-sm text-destructive">
          {error}
        </p>
      )}

      {props.stamp && <StampBanner stamp={props.stamp} />}

      <div className="flex min-h-0 flex-1">
        {/* Canvas */}
        <div className="flex-1 overflow-auto scrollbar-soft p-6">
          <div className="mx-auto max-w-[820px] space-y-1 rounded-xl border border-border bg-card p-10 shadow-soft">
            {content.length === 0 && (
              <div className="py-16 text-center text-sm text-muted-foreground">
                Add content from the panel on the right to start building your document.
              </div>
            )}
            {content.map((block) => (
              <BlockEditor
                key={block.id}
                block={block}
                roles={roles}
                selected={selectedId === block.id}
                selectedId={selectedId}
                fieldRoleId={fieldRoleId}
                onSelect={() => setSelectedId(block.id)}
                onSelectId={setSelectedId}
                onChange={(next) => changeBlock(block.id, next)}
                onRemove={() => removeBlock(block.id)}
                onMove={(dir) => moveBlock(block.id, dir)}
                registerTextarea={(el, blockId) => {
                  if (el && blockId) focusedRef.current = { el, blockId };
                }}
              />
            ))}
          </div>
        </div>

        {/* Content panel */}
        {!readOnly && (
          <aside className="flex w-80 shrink-0 flex-col gap-5 overflow-auto scrollbar-soft border-l border-border bg-card p-4">
            <Section title="Blocks">
              <div className="grid grid-cols-2 gap-2">
                {BLOCK_MENU.map(({ kind, label, icon: Icon }) => (
                  <PanelButton
                    key={kind}
                    icon={Icon}
                    label={label}
                    onClick={() => addBlock(newBlock(kind))}
                  />
                ))}
              </div>
            </Section>

            <Section title="Layout">
              <div className="grid grid-cols-2 gap-2">
                {LAYOUT_MENU.map(({ cols, label, icon: Icon }) => (
                  <PanelButton
                    key={cols}
                    icon={Icon}
                    label={label}
                    onClick={() => addBlock(newSection(cols))}
                  />
                ))}
              </div>
              <p className="mt-2 text-xs text-muted-foreground">
                Boxes and columns are containers — select one, pick its colour, border and padding,
                and add blocks inside each column.
              </p>
            </Section>

            <Section title="Fillable fields">
              <select
                value={fieldRoleId}
                onChange={(e) => setFieldRoleId(e.target.value)}
                aria-label="Field recipient"
                className="mb-2 h-8 w-full rounded-md border border-input bg-transparent px-2 text-sm"
              >
                {roles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
              <div className="grid grid-cols-2 gap-2">
                {FIELD_MENU.map(({ type, icon: Icon }) => (
                  <PanelButton
                    key={type}
                    icon={Icon}
                    label={fieldTypeLabel(type)}
                    onClick={() => {
                      const b = newBlock('field', fieldRoleId || roles[0]?.id) as Extract<
                        Block,
                        { type: 'field' }
                      >;
                      addBlock({ ...b, fieldType: type, label: fieldTypeLabel(type) });
                    }}
                  />
                ))}
              </div>
            </Section>

            <Section
              title="Variables"
              action={
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Add variable"
                  onClick={addVariable}
                >
                  <Plus className="size-4" aria-hidden="true" />
                </Button>
              }
            >
              <div className="space-y-2">
                {variables.length === 0 && (
                  <p className="text-xs text-muted-foreground">
                    Add merge variables, then insert them into text with the arrow.
                  </p>
                )}
                {variables.map((v, i) => (
                  <div key={i} className="space-y-1 rounded-md border border-border p-2">
                    <div className="flex items-center gap-1">
                      <Input
                        value={v.name}
                        onChange={(e) =>
                          setVariables((prev) =>
                            prev.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)),
                          )
                        }
                        aria-label="Variable name"
                        className="h-7 flex-1 text-xs"
                      />
                      <Button
                        variant="outline"
                        size="icon-sm"
                        aria-label={`Insert ${v.name}`}
                        onClick={() => insertVariable(v.name)}
                      >
                        <PenLine className="size-3.5" aria-hidden="true" />
                      </Button>
                    </div>
                    <Input
                      value={variableValues[v.name] ?? ''}
                      onChange={(e) =>
                        setVariableValues((prev) => ({ ...prev, [v.name]: e.target.value }))
                      }
                      placeholder="Value (used when rendered)"
                      className="h-7 text-xs"
                    />
                  </div>
                ))}
              </div>
            </Section>

            <Section
              title="Recipients"
              action={
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Add recipient role"
                  onClick={addRole}
                >
                  <Plus className="size-4" aria-hidden="true" />
                </Button>
              }
            >
              <div className="space-y-2">
                {roles.map((r) => (
                  <div key={r.id} className="space-y-1 rounded-md border border-border p-2">
                    <div className="flex items-center gap-2">
                      <span
                        className="size-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: r.color }}
                      />
                      <Input
                        value={r.name}
                        onChange={(e) =>
                          setRoles((prev) =>
                            prev.map((x) => (x.id === r.id ? { ...x, name: e.target.value } : x)),
                          )
                        }
                        aria-label="Role name"
                        className="h-7 flex-1 text-xs font-medium"
                      />
                    </div>
                    <Input
                      value={bindingOf(r.id)?.email ?? ''}
                      onChange={(e) => setBinding(r.id, 'email', e.target.value)}
                      placeholder="email@company.com"
                      className="h-7 text-xs"
                    />
                  </div>
                ))}
              </div>
            </Section>
          </aside>
        )}
      </div>

      <Dialog open={sendOpen} onOpenChange={setSendOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Send for signature</DialogTitle>
            <DialogDescription>
              Your document is rendered to a PDF and sent to the recipients who have a field
              assigned, in role order, using the signing pipeline. Recipients without a field are
              skipped.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="send-message">Message (optional)</Label>
            <Textarea
              id="send-message"
              value={sendMessage}
              onChange={(e) => setSendMessage(e.target.value)}
              rows={3}
              placeholder="Add a note for the signers…"
            />
          </div>
          <DialogFooter>
            <Button onClick={doSend} disabled={sending}>
              <Send className="mr-1.5 size-4" aria-hidden="true" />
              {sending ? 'Rendering & sending…' : 'Render & send'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function StampBanner({ stamp }: { stamp: DocumentStampInfo }) {
  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-amber-500/30 bg-amber-500/10 px-4 py-1.5 text-sm text-amber-800 dark:text-amber-300">
      <Stamp className="size-4 shrink-0" aria-hidden="true" />
      <span className="font-medium">e-Stamped</span>
      <span className="text-amber-700/80 dark:text-amber-300/80">
        {stamp.certificateNumber} · ₹{stamp.stampValue} · {stamp.payableState}
        {stamp.parties.length > 0 && ` · ${stamp.parties.join(' / ')}`}
      </span>
      {stamp.simulated && (
        <Badge variant="secondary" className="bg-amber-500/20 text-amber-800 dark:text-amber-200">
          Simulated
        </Badge>
      )}
      {stamp.status === 'pending' && (
        <Badge variant="secondary" className="bg-amber-500/20 text-amber-800 dark:text-amber-200">
          Payment pending
        </Badge>
      )}
      <span className="ml-auto text-xs text-amber-700/70 dark:text-amber-300/70">
        Becomes page 1 of the rendered agreement
      </span>
    </div>
  );
}

function SaveIndicator({ state, readOnly }: { state: SaveState; readOnly: boolean }) {
  if (readOnly) return null;
  const text =
    state === 'saving'
      ? 'Saving…'
      : state === 'saved'
        ? 'Saved'
        : state === 'error'
          ? 'Save failed'
          : '';
  return <span className="text-xs text-muted-foreground">{text}</span>;
}

function Section({
  title,
  action,
  children,
}: {
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section>
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {title}
        </h3>
        {action}
      </div>
      {children}
    </section>
  );
}

function PanelButton({
  icon: Icon,
  label,
  onClick,
}: {
  icon: typeof Type;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        'flex items-center gap-2 rounded-lg border border-border bg-card px-2.5 py-2 text-left text-sm transition-colors hover:border-primary/50 hover:bg-accent',
      )}
    >
      <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      <span className="truncate">{label}</span>
    </button>
  );
}
