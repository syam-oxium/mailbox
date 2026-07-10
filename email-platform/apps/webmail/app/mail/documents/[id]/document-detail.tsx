'use client';

import { useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  Input,
  Label,
  Separator,
  Textarea,
  cn,
} from '@email-platform/ui';
import {
  CheckCircle2,
  Clock,
  Download,
  FileSignature,
  Link as LinkIcon,
  Lock,
  LockOpen,
  Plus,
  Send,
  Trash2,
  Upload,
  XCircle,
} from 'lucide-react';
import type { ActionResult } from '@app/lib/action-types';
import {
  cancelSignatureRequest,
  createSignatureRequest,
  decideApproval,
  deleteDocument,
  lockDocument,
  requestApproval,
  retrySeal,
  shareDocument,
  unlockDocument,
  unshareDocument,
} from '../actions';

export interface DocumentDetailProps {
  id: string;
  title: string;
  ownerId: string;
  myEmail: string;
  canEdit: boolean;
  canManage: boolean;
  lock: { heldBy: string; acquiredAt: string } | null;
  versions: Array<{
    version: number;
    filename: string;
    contentType: string;
    size: number;
    uploadedBy: string;
    uploadedAt: string;
    note: string | null;
  }>;
  shares: Array<{ email: string; role: 'viewer' | 'editor'; addedBy: string; addedAt: string }>;
  approval: {
    status: 'pending' | 'approved' | 'rejected';
    requestedBy: string;
    version: number;
    message: string | null;
    myTurn: boolean;
    steps: Array<{
      approver: string;
      status: 'pending' | 'approved' | 'rejected';
      decidedAt: string | null;
      comment: string | null;
    }>;
  } | null;
  requests: Array<{
    id: string;
    status: 'pending' | 'completed' | 'declined' | 'cancelled';
    createdBy: string;
    createdAt: string;
    version: number;
    message: string | null;
    completedAt: string | null;
    sealedSha256: string | null;
    finalizeError: string | null;
    signers: Array<{
      email: string;
      name: string | null;
      order: number;
      status: 'waiting' | 'pending' | 'signed' | 'declined';
      viewedAt: string | null;
      signedAt: string | null;
      declineReason: string | null;
      signPath: string | null;
    }>;
  }>;
  audit: Array<{ id: string; at: string; actor: string; action: string; detail: string | null }>;
}

function formatWhen(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  // Fixed locale: this renders during SSR too, and a server/browser locale mismatch is a
  // hydration error.
  return d.toLocaleString('en-GB', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const SIGNER_STATUS: Record<string, { label: string; className: string }> = {
  waiting: { label: 'Waiting', className: 'text-muted-foreground' },
  pending: { label: 'Their turn', className: 'text-amber-600 dark:text-amber-400' },
  signed: { label: 'Signed', className: 'text-emerald-600 dark:text-emerald-400' },
  declined: { label: 'Declined', className: 'text-red-600 dark:text-red-400' },
};

const AUDIT_LABEL: Record<string, string> = {
  created: 'created the document',
  version_added: 'uploaded a new version',
  renamed: 'renamed the document',
  shared: 'shared the document',
  unshared: 'removed access',
  locked: 'checked the document out',
  unlocked: 'checked the document in',
  approval_requested: 'requested approval',
  approval_approved: 'approved',
  approval_rejected: 'rejected',
  signature_requested: 'sent for signature',
  signature_viewed: 'opened the signing page',
  signed: 'signed',
  sign_declined: 'declined to sign',
  signature_cancelled: 'cancelled the signature request',
  completed_sealed: 'sealed the completed document',
  deleted: 'deleted the document',
};

export function DocumentDetailView(props: DocumentDetailProps) {
  const router = useRouter();
  const [status, setStatus] = useState<ActionResult | null>(null);
  const [pending, startTransition] = useTransition();

  const act = (fn: () => Promise<ActionResult>) =>
    startTransition(async () => {
      const result = await fn();
      setStatus(result);
      if (result.ok) router.refresh();
    });

  const iHoldLock = props.lock?.heldBy === props.myEmail;
  const hasOpenRequest = props.requests.some((r) => r.status === 'pending');

  return (
    <div className="space-y-6">
      {status?.message && (
        <p
          role={status.ok ? 'status' : 'alert'}
          className={cn(
            'rounded-lg px-3 py-2 text-sm',
            status.ok ? 'bg-muted text-foreground' : 'bg-destructive/10 text-destructive',
          )}
        >
          {status.message}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {props.canEdit &&
          (props.lock ? (
            <Button
              variant="outline"
              size="sm"
              disabled={pending || (!iHoldLock && !props.canManage)}
              onClick={() => act(() => unlockDocument(props.id))}
            >
              <LockOpen className="mr-1.5 size-4" aria-hidden="true" />
              {iHoldLock ? 'Check in' : `Release ${props.lock.heldBy}'s lock`}
            </Button>
          ) : (
            <Button
              variant="outline"
              size="sm"
              disabled={pending}
              onClick={() => act(() => lockDocument(props.id))}
            >
              <Lock className="mr-1.5 size-4" aria-hidden="true" />
              Check out
            </Button>
          ))}
        {props.canManage && !hasOpenRequest && (
          <SendForSignatureDialog documentId={props.id} disabled={pending} onDone={act} />
        )}
        {props.canManage && !props.approval && (
          <RequestApprovalDialog documentId={props.id} disabled={pending} onDone={act} />
        )}
        {props.canManage && (
          <Button
            variant="ghost"
            size="sm"
            disabled={pending}
            className="text-muted-foreground hover:text-destructive"
            onClick={() => {
              if (window.confirm('Delete this document and all its versions?')) {
                startTransition(async () => {
                  const result = await deleteDocument(props.id);
                  setStatus(result);
                  if (result.ok) router.push('/mail/documents');
                });
              }
            }}
          >
            <Trash2 className="mr-1.5 size-4" aria-hidden="true" />
            Delete
          </Button>
        )}
      </div>

      {props.lock && (
        <p className="flex items-center gap-2 rounded-lg bg-amber-500/10 px-3 py-2 text-sm text-amber-700 dark:text-amber-400">
          <Lock className="size-4" aria-hidden="true" />
          Checked out by {props.lock.heldBy} since {formatWhen(props.lock.acquiredAt)} — only they
          can add versions.
        </p>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <VersionsCard {...props} pending={pending} />
        <div className="space-y-6">
          {props.approval && (
            <ApprovalCard {...props} approval={props.approval} onAct={act} pending={pending} />
          )}
          <SigningCard {...props} onAct={act} pending={pending} />
          {props.canManage && <SharingCard {...props} onAct={act} pending={pending} />}
          <AuditCard audit={props.audit} />
        </div>
      </div>
    </div>
  );
}

function VersionsCard(props: DocumentDetailProps & { pending: boolean }) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const upload = async () => {
    const file = fileRef.current?.files?.[0];
    if (!file) {
      setError('Choose a file first.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const form = new FormData();
      form.set('file', file);
      if (note.trim()) form.set('note', note.trim());
      const res = await fetch(`/api/documents/${props.id}/versions`, {
        method: 'POST',
        body: form,
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(body.error ?? 'Upload failed.');
        return;
      }
      setNote('');
      if (fileRef.current) fileRef.current.value = '';
      router.refresh();
    } catch {
      setError('Upload failed — check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Versions</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {props.canEdit && (
          <div className="space-y-2 rounded-xl border border-dashed border-border p-3">
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input
                ref={fileRef}
                type="file"
                aria-label="New version file"
                disabled={busy}
                className="flex-1 cursor-pointer"
              />
              <Input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="What changed? (optional)"
                aria-label="Version note"
                disabled={busy}
                className="flex-1"
              />
              <Button size="sm" onClick={upload} disabled={busy} className="shrink-0">
                <Upload className="mr-1.5 size-4" aria-hidden="true" />
                {busy ? 'Uploading…' : 'New version'}
              </Button>
            </div>
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
          </div>
        )}
        <ul className="space-y-2">
          {props.versions.map((v) => (
            <li
              key={v.version}
              className="flex items-center gap-3 rounded-xl border border-border p-3"
            >
              <Badge variant="secondary" className="shrink-0">
                v{v.version}
              </Badge>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{v.filename}</p>
                <p className="truncate text-xs text-muted-foreground">
                  {formatSize(v.size)} · {v.uploadedBy} · {formatWhen(v.uploadedAt)}
                  {v.note && ` · ${v.note}`}
                </p>
              </div>
              <Button asChild variant="ghost" size="icon-sm" aria-label={`Download v${v.version}`}>
                <a href={`/api/documents/${props.id}/versions/${v.version}?download=1`}>
                  <Download className="size-4" aria-hidden="true" />
                </a>
              </Button>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

function ApprovalCard({
  approval,
  id,
  onAct,
  pending,
}: DocumentDetailProps & {
  approval: NonNullable<DocumentDetailProps['approval']>;
  onAct: (fn: () => Promise<ActionResult>) => void;
  pending: boolean;
}) {
  const [comment, setComment] = useState('');
  const icon =
    approval.status === 'approved' ? (
      <CheckCircle2 className="size-4 text-emerald-500" aria-hidden="true" />
    ) : approval.status === 'rejected' ? (
      <XCircle className="size-4 text-red-500" aria-hidden="true" />
    ) : (
      <Clock className="size-4 text-amber-500" aria-hidden="true" />
    );

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          {icon}
          Approval — {approval.status} (v{approval.version})
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {approval.message && <p className="text-sm text-muted-foreground">“{approval.message}”</p>}
        <ol className="space-y-1.5">
          {approval.steps.map((step, i) => (
            <li key={step.approver} className="flex items-center gap-2 text-sm">
              <span className="w-5 text-xs text-muted-foreground">{i + 1}.</span>
              <span className="min-w-0 flex-1 truncate">{step.approver}</span>
              <span
                className={cn(
                  'text-xs',
                  step.status === 'approved' && 'text-emerald-600 dark:text-emerald-400',
                  step.status === 'rejected' && 'text-red-600 dark:text-red-400',
                  step.status === 'pending' && 'text-muted-foreground',
                )}
              >
                {step.status}
                {step.comment && ` — “${step.comment}”`}
              </span>
            </li>
          ))}
        </ol>
        {approval.myTurn && (
          <div className="space-y-2 rounded-xl border border-border p-3">
            <Label htmlFor="approval-comment">Your decision</Label>
            <Textarea
              id="approval-comment"
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Comment (optional)"
              rows={2}
            />
            <div className="flex gap-2">
              <Button
                size="sm"
                disabled={pending}
                onClick={() => onAct(() => decideApproval(id, 'approved', comment))}
              >
                Approve
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={pending}
                className="text-destructive"
                onClick={() => onAct(() => decideApproval(id, 'rejected', comment))}
              >
                Reject
              </Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function SigningCard({
  requests,
  id,
  canManage,
  onAct,
  pending,
}: DocumentDetailProps & { onAct: (fn: () => Promise<ActionResult>) => void; pending: boolean }) {
  const [copied, setCopied] = useState<string | null>(null);
  if (requests.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <FileSignature className="size-4" aria-hidden="true" />
            Signatures
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">
            Not sent for signature yet. Use “Send for signature” above — signers get an email link
            and sign in order; the finished PDF is certificate-stamped and sealed.
          </p>
        </CardContent>
      </Card>
    );
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <FileSignature className="size-4" aria-hidden="true" />
          Signatures
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {requests.map((r) => (
          <div key={r.id} className="space-y-2 rounded-xl border border-border p-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-medium">
                v{r.version} · {formatWhen(r.createdAt)} ·{' '}
                <span
                  className={cn(
                    r.status === 'completed' && 'text-emerald-600 dark:text-emerald-400',
                    r.status === 'pending' && 'text-amber-600 dark:text-amber-400',
                    (r.status === 'declined' || r.status === 'cancelled') &&
                      'text-red-600 dark:text-red-400',
                  )}
                >
                  {r.status}
                </span>
              </p>
              <div className="flex items-center gap-1">
                {r.status === 'completed' && (
                  <Button asChild variant="outline" size="sm">
                    <a href={`/api/documents/${id}/signed/${r.id}?download=1`}>
                      <Download className="mr-1.5 size-4" aria-hidden="true" />
                      Signed PDF
                    </a>
                  </Button>
                )}
                {canManage && r.status === 'pending' && (
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={pending}
                    className="text-muted-foreground hover:text-destructive"
                    onClick={() => onAct(() => cancelSignatureRequest(id, r.id))}
                  >
                    Cancel
                  </Button>
                )}
              </div>
            </div>
            <ol className="space-y-1.5">
              {r.signers.map((s) => (
                <li key={s.email} className="flex items-center gap-2 text-sm">
                  <span className="w-5 text-xs text-muted-foreground">{s.order}.</span>
                  <span className="min-w-0 flex-1 truncate">
                    {s.name ? `${s.name} <${s.email}>` : s.email}
                  </span>
                  <span className={cn('text-xs', SIGNER_STATUS[s.status]?.className)}>
                    {SIGNER_STATUS[s.status]?.label}
                    {s.signedAt && ` ${formatWhen(s.signedAt)}`}
                    {s.declineReason && ` — “${s.declineReason}”`}
                  </span>
                  {s.signPath && (s.status === 'pending' || r.status === 'completed') && (
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Copy signing link for ${s.email}`}
                      onClick={async () => {
                        await navigator.clipboard.writeText(
                          `${window.location.origin}${s.signPath}`,
                        );
                        setCopied(s.email);
                        setTimeout(() => setCopied(null), 1500);
                      }}
                    >
                      {copied === s.email ? (
                        <CheckCircle2 className="size-3.5 text-emerald-500" aria-hidden="true" />
                      ) : (
                        <LinkIcon className="size-3.5" aria-hidden="true" />
                      )}
                    </Button>
                  )}
                </li>
              ))}
            </ol>
            {r.sealedSha256 && (
              <p className="truncate text-xs text-muted-foreground">
                Sealed · SHA-256 {r.sealedSha256}
              </p>
            )}
            {r.finalizeError && r.status === 'pending' && (
              <div className="flex flex-wrap items-center gap-2 rounded-lg bg-destructive/10 px-3 py-2">
                <p className="min-w-0 flex-1 text-xs text-destructive">
                  Everyone has signed but sealing failed: {r.finalizeError}
                </p>
                {canManage && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={pending}
                    onClick={() => onAct(() => retrySeal(id, r.id))}
                  >
                    Retry sealing
                  </Button>
                )}
              </div>
            )}
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

function SharingCard({
  shares,
  id,
  onAct,
  pending,
}: DocumentDetailProps & { onAct: (fn: () => Promise<ActionResult>) => void; pending: boolean }) {
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'viewer' | 'editor'>('viewer');
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Sharing</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-col gap-2 sm:flex-row">
          <Input
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="person@company.com"
            aria-label="Share with email"
            className="flex-1"
          />
          <select
            value={role}
            onChange={(e) => setRole(e.target.value as 'viewer' | 'editor')}
            aria-label="Access level"
            className="h-9 rounded-md border border-input bg-transparent px-3 text-sm"
          >
            <option value="viewer">Viewer</option>
            <option value="editor">Editor</option>
          </select>
          <Button
            size="sm"
            disabled={pending || !email.trim()}
            onClick={() =>
              onAct(async () => {
                const result = await shareDocument(id, email, role);
                if (result.ok) setEmail('');
                return result;
              })
            }
          >
            <Plus className="mr-1 size-4" aria-hidden="true" />
            Share
          </Button>
        </div>
        {shares.length > 0 && (
          <ul className="space-y-1.5">
            {shares.map((s) => (
              <li key={s.email} className="flex items-center gap-2 text-sm">
                <span className="min-w-0 flex-1 truncate">{s.email}</span>
                <Badge variant="secondary">{s.role}</Badge>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  disabled={pending}
                  aria-label={`Remove ${s.email}`}
                  className="text-muted-foreground hover:text-destructive"
                  onClick={() => onAct(() => unshareDocument(id, s.email))}
                >
                  <Trash2 className="size-3.5" aria-hidden="true" />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function AuditCard({ audit }: { audit: DocumentDetailProps['audit'] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Activity</CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="space-y-2">
          {audit.map((e) => (
            <li key={e.id} className="text-sm">
              <span className="font-medium">{e.actor}</span>{' '}
              <span className="text-muted-foreground">{AUDIT_LABEL[e.action] ?? e.action}</span>
              {e.detail && <span className="text-muted-foreground"> — {e.detail}</span>}
              <span className="block text-xs text-muted-foreground/70">{formatWhen(e.at)}</span>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

function RequestApprovalDialog({
  documentId,
  disabled,
  onDone,
}: {
  documentId: string;
  disabled: boolean;
  onDone: (fn: () => Promise<ActionResult>) => void;
}) {
  const [open, setOpen] = useState(false);
  const [approvers, setApprovers] = useState('');
  const [message, setMessage] = useState('');
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" disabled={disabled}>
          <CheckCircle2 className="mr-1.5 size-4" aria-hidden="true" />
          Request approval
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Request approval</DialogTitle>
          <DialogDescription>
            Approvers review in the order listed and are emailed when it&apos;s their turn.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="approvers">Approvers (comma-separated emails, in order)</Label>
            <Input
              id="approvers"
              value={approvers}
              onChange={(e) => setApprovers(e.target.value)}
              placeholder="legal@company.com, cfo@company.com"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="approval-message">Message (optional)</Label>
            <Textarea
              id="approval-message"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              rows={2}
            />
          </div>
        </div>
        <DialogFooter>
          <Button
            onClick={() => {
              setOpen(false);
              onDone(() => requestApproval(documentId, approvers, message));
            }}
            disabled={!approvers.trim()}
          >
            <Send className="mr-1.5 size-4" aria-hidden="true" />
            Request
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

interface SignerDraft {
  email: string;
  name: string;
}

function SendForSignatureDialog({
  documentId,
  disabled,
  onDone,
}: {
  documentId: string;
  disabled: boolean;
  onDone: (fn: () => Promise<ActionResult>) => void;
}) {
  const [open, setOpen] = useState(false);
  const [signers, setSigners] = useState<SignerDraft[]>([{ email: '', name: '' }]);
  const [message, setMessage] = useState('');

  const setSigner = (i: number, patch: Partial<SignerDraft>) =>
    setSigners((prev) => prev.map((s, j) => (j === i ? { ...s, ...patch } : s)));

  const valid = signers.some((s) => s.email.trim().includes('@'));

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" disabled={disabled}>
          <FileSignature className="mr-1.5 size-4" aria-hidden="true" />
          Send for signature
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Send for signature</DialogTitle>
          <DialogDescription>
            Signers are emailed a secure link and sign in order — no account needed. The finished
            PDF gets a signature certificate page and a tamper-evident seal.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          {signers.map((s, i) => (
            <div key={i} className="flex items-center gap-2">
              <span className="w-5 text-xs text-muted-foreground">{i + 1}.</span>
              <Input
                value={s.email}
                onChange={(e) => setSigner(i, { email: e.target.value })}
                placeholder="signer@company.com"
                aria-label={`Signer ${i + 1} email`}
                className="flex-1"
              />
              <Input
                value={s.name}
                onChange={(e) => setSigner(i, { name: e.target.value })}
                placeholder="Name (optional)"
                aria-label={`Signer ${i + 1} name`}
                className="w-36"
              />
              {signers.length > 1 && (
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Remove signer ${i + 1}`}
                  onClick={() => setSigners((prev) => prev.filter((_, j) => j !== i))}
                >
                  <Trash2 className="size-3.5" aria-hidden="true" />
                </Button>
              )}
            </div>
          ))}
          <Button
            variant="outline"
            size="sm"
            onClick={() => setSigners((prev) => [...prev, { email: '', name: '' }])}
          >
            <Plus className="mr-1 size-4" aria-hidden="true" />
            Add signer
          </Button>
          <Separator />
          <div className="space-y-1.5">
            <Label htmlFor="sign-message">Message (optional)</Label>
            <Textarea
              id="sign-message"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              rows={2}
            />
          </div>
        </div>
        <DialogFooter>
          <Button
            disabled={!valid}
            onClick={() => {
              setOpen(false);
              onDone(() =>
                createSignatureRequest(
                  documentId,
                  signers
                    .filter((s) => s.email.trim())
                    .map((s) => ({ email: s.email.trim(), name: s.name.trim() || undefined })),
                  message,
                ),
              );
            }}
          >
            <Send className="mr-1.5 size-4" aria-hidden="true" />
            Send
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
