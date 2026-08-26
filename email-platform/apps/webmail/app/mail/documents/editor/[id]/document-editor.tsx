'use client';

/**
 * The document editor shell — five zones, per the charted PandaDoc grammar:
 *   1. top bar (title, status sentence, recipient avatars, Send)
 *   2. modal context toolbar (document controls ⇄ rich-text toolbar)
 *   3. paged canvas
 *   4. exclusive panel slot (~360px; Content / Recipients / Variables / Design / Info,
 *      swapped in place by the field properties panel while a field is selected)
 *   5. icon rail driving the slot
 */

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  Badge,
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  cn,
} from '@email-platform/ui';
import {
  ArrowLeft,
  Braces,
  Download,
  History,
  Info,
  LayoutTemplate,
  Library,
  MoreHorizontal,
  Palette,
  Plus,
  Send,
  Stamp,
  Trash2,
  Users,
} from 'lucide-react';
import type { Block } from '@email-platform/doc-authoring/domain/blocks';
import type {
  RecipientBinding,
  RecipientRole,
} from '@email-platform/doc-authoring/domain/recipients';
import type { VariableDef, VariableValues } from '@email-platform/doc-authoring/domain/variables';
import type { DocumentStampInfo } from '@email-platform/doc-authoring/domain/stamp-info';
import type { DocumentTheme } from '@email-platform/doc-authoring/domain/theme';
import { deleteAuthoredDocument, saveAsTemplate } from '../../authoring-actions';
import { Canvas } from './canvas';
import { ContextToolbar } from './context-toolbar';
import { findAnywhere } from './block-ops';
import { EditorProvider, useEditor, type PanelId } from './editor-context';
import { useEditorDoc, type SaveState } from './editor-state';
import { ContentPanel } from './panel-content';
import { DesignPanel } from './panel-design';
import { FieldPanel } from './panel-field';
import { InfoPanel, type EditorMeta } from './panel-info';
import { LibraryPanel } from './panel-library';
import { RecipientsPanel } from './panel-recipients';
import { VariablesPanel } from './panel-variables';
import { SendDialog, type SendOptions } from './send-dialog';
import { VersionsDialog } from './versions-dialog';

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
  theme: DocumentTheme | null;
  createdAt: string;
  updatedAt: string;
}

export function DocumentEditor(props: DocumentEditorProps) {
  const readOnly = props.status === 'sent';
  const [sending, setSending] = useState(false);
  const [present, setPresent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onSaveError = useCallback((message: string) => setError(message), []);
  const api = useEditorDoc({
    id: props.id,
    initial: {
      title: props.title,
      content: props.content,
      variables: props.variables,
      variableValues: props.variableValues,
      roles: props.roles,
      bindings: props.bindings,
      theme: props.theme,
    },
    readOnly,
    sending,
    onSaveError,
  });

  const meta: EditorMeta = {
    id: props.id,
    status: props.status,
    signingDocumentId: props.signingDocumentId,
    createdAt: props.createdAt,
    updatedAt: props.updatedAt,
    stamp: props.stamp,
  };

  return (
    <EditorProvider
      readOnly={readOnly}
      present={present}
      api={api}
      initialRoleId={props.roles[0]?.id ?? ''}
    >
      <EditorShell
        meta={meta}
        error={error}
        setError={setError}
        sending={sending}
        setSending={setSending}
        present={present}
        setPresent={setPresent}
      />
    </EditorProvider>
  );
}

function EditorShell({
  meta,
  error,
  setError,
  sending,
  setSending,
  present,
  setPresent,
}: {
  meta: EditorMeta;
  error: string | null;
  setError: (e: string | null) => void;
  sending: boolean;
  setSending: (v: boolean) => void;
  present: boolean;
  setPresent: (v: boolean) => void;
}) {
  const router = useRouter();
  const { doc, api, readOnly, selectedId, panel, setPanel } = useEditorShellState();
  const [sendOpen, setSendOpen] = useState(false);
  const [versionsOpen, setVersionsOpen] = useState(false);

  // Global model undo/redo (⌘Z / ⇧⌘Z) — skipped inside native inputs, which keep their own.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'z') return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      e.preventDefault();
      if (e.shiftKey) api.redo();
      else api.undo();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [api]);

  const doSend = async (message: string, options: SendOptions) => {
    setSending(true);
    setError(null);
    try {
      // Route handler (nodejs runtime): saves the latest state, renders the blocks to a PDF, and
      // opens the e-sign request — keeping the large block JSON off the Server-Action transport.
      const res = await fetch(`/api/documents/authoring/${meta.id}/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ patch: api.patch(), message, options }),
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
    const name = window.prompt('Template name', doc.title);
    if (name === null) return;
    const result = await saveAsTemplate(meta.id, name);
    if (!result.ok) setError(result.message ?? 'Could not save the template.');
  };

  const doDelete = async () => {
    if (!window.confirm('Delete this draft? This cannot be undone.')) return;
    const result = await deleteAuthoredDocument(meta.id);
    if (result.ok) router.push('/mail/documents');
    else setError(result.message ?? 'Could not delete the draft.');
  };

  const selectedField = selectedId ? findAnywhere(doc.content, selectedId) : null;
  const showFieldPanel =
    !present && !readOnly && selectedField !== null && selectedField.type === 'field';

  return (
    <div className="flex h-full min-h-0 flex-col bg-muted/30">
      <TopBar
        meta={meta}
        saveState={api.saveState}
        onSaveTemplate={doSaveTemplate}
        onDelete={doDelete}
        onOpenSend={() => setSendOpen(true)}
        onOpenInfo={() => setPanel('info')}
        onOpenVersions={() => setVersionsOpen(true)}
      />
      <ContextToolbar present={present} onTogglePresent={() => setPresent(!present)} />

      {error && (
        <p role="alert" className="shrink-0 bg-destructive/10 px-4 py-1.5 text-sm text-destructive">
          {error}
        </p>
      )}
      {meta.stamp && !present && <StampBanner stamp={meta.stamp} />}

      <div className="flex min-h-0 flex-1">
        <Canvas />

        {!present && (
          <>
            <aside
              className="w-[340px] shrink-0 overflow-auto scrollbar-soft border-l border-border bg-card p-4"
              aria-label="Editor panel"
            >
              {showFieldPanel && selectedField?.type === 'field' ? (
                <FieldPanel block={selectedField} />
              ) : readOnly && panel !== 'info' ? (
                <InfoPanel meta={meta} />
              ) : (
                <PanelBody panel={panel} meta={meta} />
              )}
            </aside>
            <IconRail readOnly={readOnly} />
          </>
        )}
      </div>

      <SendDialog open={sendOpen} onOpenChange={setSendOpen} sending={sending} onSend={doSend} />
      <VersionsDialog
        documentId={meta.id}
        open={versionsOpen}
        onOpenChange={setVersionsOpen}
        saveBusy={api.saveState === 'saving'}
      />
    </div>
  );
}

/** Narrow re-export of the context pieces the shell uses (keeps the JSX above readable). */
function useEditorShellState() {
  const { doc, api, readOnly, selectedId, panel, setPanel } = useEditor();
  return { doc, api, readOnly, selectedId, panel, setPanel };
}

function PanelBody({ panel, meta }: { panel: PanelId; meta: EditorMeta }) {
  switch (panel) {
    case 'content':
      return <ContentPanel />;
    case 'recipients':
      return <RecipientsPanel />;
    case 'variables':
      return <VariablesPanel />;
    case 'library':
      return <LibraryPanel />;
    case 'design':
      return <DesignPanel />;
    case 'info':
      return <InfoPanel meta={meta} />;
  }
}

const RAIL_ITEMS: { id: PanelId; label: string; icon: typeof Plus }[] = [
  { id: 'content', label: 'Content', icon: Plus },
  { id: 'recipients', label: 'Recipients', icon: Users },
  { id: 'variables', label: 'Variables', icon: Braces },
  { id: 'library', label: 'Library', icon: Library },
  { id: 'design', label: 'Design', icon: Palette },
  { id: 'info', label: 'Document info', icon: Info },
];

function IconRail({ readOnly }: { readOnly: boolean }) {
  const { panel, setPanel, select } = useEditor();
  const items = readOnly ? RAIL_ITEMS.filter((i) => i.id === 'info') : RAIL_ITEMS;
  return (
    <nav
      aria-label="Editor panels"
      className="flex w-12 shrink-0 flex-col items-center gap-1 border-l border-border bg-card py-3"
    >
      {items.map(({ id, label, icon: Icon }) => (
        <button
          key={id}
          type="button"
          title={label}
          aria-label={label}
          aria-pressed={panel === id}
          onClick={() => {
            setPanel(id);
            select(null); // leaving field properties returns the slot to the chosen panel
          }}
          className={cn(
            'relative flex size-9 items-center justify-center rounded-lg transition-colors',
            panel === id
              ? 'bg-primary/10 text-primary'
              : 'text-muted-foreground hover:bg-accent hover:text-foreground',
          )}
        >
          <Icon className="size-5" aria-hidden="true" />
          {panel === id && (
            <span className="absolute -right-1.5 top-1.5 h-6 w-0.5 rounded bg-primary" />
          )}
        </button>
      ))}
    </nav>
  );
}

function TopBar({
  meta,
  saveState,
  onSaveTemplate,
  onDelete,
  onOpenSend,
  onOpenInfo,
  onOpenVersions,
}: {
  meta: EditorMeta;
  saveState: SaveState;
  onSaveTemplate: () => void;
  onDelete: () => void;
  onOpenSend: () => void;
  onOpenInfo: () => void;
  onOpenVersions: () => void;
}) {
  const { doc, api, readOnly } = useEditor();
  const savedText =
    saveState === 'saving'
      ? 'Saving…'
      : saveState === 'error'
        ? 'Save failed'
        : saveState === 'saved'
          ? 'Saved'
          : '';

  return (
    <header className="flex h-12 shrink-0 items-center gap-2.5 border-b border-border bg-card px-3">
      <Button asChild variant="ghost" size="icon-sm" aria-label="Back to documents">
        <Link href="/mail/documents">
          <ArrowLeft className="size-4" aria-hidden="true" />
        </Link>
      </Button>

      <div className="flex min-w-0 flex-1 items-center gap-2">
        <input
          value={doc.title}
          onChange={(e) => api.apply((d) => ({ ...d, title: e.target.value }), 'title')}
          disabled={readOnly}
          aria-label="Document title"
          className="min-w-0 max-w-[340px] flex-shrink truncate bg-transparent text-[15px] font-semibold outline-none"
        />
        <Badge variant="outline" className="shrink-0 text-[10px] uppercase tracking-wide">
          Documents
        </Badge>
        <span className="hidden shrink-0 items-center gap-1.5 text-xs text-muted-foreground sm:flex">
          <span
            className={cn(
              'size-1.5 rounded-full',
              meta.status === 'sent' ? 'bg-primary' : 'bg-muted-foreground/50',
            )}
          />
          {meta.status === 'sent' ? 'Sent' : 'Draft'}
          {savedText && <span aria-live="polite">· {savedText}</span>}
        </span>
      </div>

      <AvatarStack />

      {readOnly ? (
        <Badge variant="secondary">Sent for signature</Badge>
      ) : (
        <Button size="sm" onClick={onOpenSend}>
          <Send className="mr-1.5 size-4" aria-hidden="true" />
          Send
        </Button>
      )}

      <Button variant="ghost" size="icon-sm" aria-label="Document info" onClick={onOpenInfo}>
        <Info className="size-4" aria-hidden="true" />
      </Button>

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label="More actions">
            <MoreHorizontal className="size-4" aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={onSaveTemplate} disabled={readOnly}>
            <LayoutTemplate className="mr-2 size-4" aria-hidden="true" />
            Save as template
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <a href={`/api/documents/authoring/${meta.id}/pdf?download=1`}>
              <Download className="mr-2 size-4" aria-hidden="true" />
              Download PDF
            </a>
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={onOpenVersions} disabled={readOnly}>
            <History className="mr-2 size-4" aria-hidden="true" />
            Version history
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onSelect={onDelete}
            disabled={readOnly}
            className="text-destructive focus:text-destructive"
          >
            <Trash2 className="mr-2 size-4" aria-hidden="true" />
            Delete draft
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </header>
  );
}

function AvatarStack() {
  const { doc } = useEditor();
  const withPeople = doc.roles.slice(0, 5);
  if (withPeople.length === 0) return null;
  return (
    <div className="hidden items-center md:flex" aria-label="Recipients">
      {withPeople.map((role, i) => {
        const binding = doc.bindings.find((b) => b.roleId === role.id);
        const source = binding?.name || binding?.email || role.name;
        const initials = source
          .split(/[\s@._-]+/)
          .filter(Boolean)
          .slice(0, 2)
          .map((part) => part[0]?.toUpperCase())
          .join('');
        return (
          <span
            key={role.id}
            title={`${role.name}${binding?.email ? ` · ${binding.email}` : ''}`}
            className="flex size-7 items-center justify-center rounded-full border-2 border-card text-[10px] font-bold text-white"
            style={{ backgroundColor: role.color, marginLeft: i === 0 ? 0 : -8 }}
          >
            {initials || '?'}
          </span>
        );
      })}
      {doc.roles.length > 5 && (
        <span className="ml-1 text-xs text-muted-foreground">+{doc.roles.length - 5}</span>
      )}
    </div>
  );
}

function StampBanner({ stamp }: { stamp: DocumentStampInfo }) {
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-amber-500/30 bg-amber-500/10 px-4 py-1.5 text-sm text-amber-800 dark:text-amber-300">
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
