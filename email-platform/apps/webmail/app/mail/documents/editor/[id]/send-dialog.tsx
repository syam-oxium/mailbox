'use client';

/**
 * The send gate (charted pipeline): before anything renders, the dialog shows exactly who will be
 * asked to sign (roles that own fields, in signing order), flags unassigned fields and unbound
 * emails, and only then hands off to the render→e-sign route.
 */

import { useMemo, useState } from 'react';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Label,
  Textarea,
} from '@email-platform/ui';
import { AlertTriangle, Send } from 'lucide-react';
import { allFields } from '@email-platform/doc-authoring/domain/blocks';
import { useEditor } from './editor-context';

export interface SendOptions {
  /** Days until a still-pending envelope lapses; undefined = never expires. */
  expiresInDays?: number;
  /** Automatic nudges to the active signer. */
  reminders?: { firstAfterDays: number; repeatEveryDays?: number };
}

export function SendDialog({
  open,
  onOpenChange,
  sending,
  onSend,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sending: boolean;
  onSend: (message: string, options: SendOptions) => void;
}) {
  const { doc } = useEditor();
  const [message, setMessage] = useState('');
  const [expires, setExpires] = useState(true);
  const [expiresInDays, setExpiresInDays] = useState(60);
  const [remind, setRemind] = useState(false);
  const [firstAfterDays, setFirstAfterDays] = useState(5);
  const [repeatEvery, setRepeatEvery] = useState(true);
  const [repeatEveryDays, setRepeatEveryDays] = useState(7);

  const clamp = (value: number, max: number) =>
    Math.max(1, Math.min(max, Math.round(Number.isFinite(value) ? value : 1)));
  const options = (): SendOptions => ({
    ...(expires ? { expiresInDays: clamp(expiresInDays, 365) } : {}),
    ...(remind
      ? {
          reminders: {
            firstAfterDays: clamp(firstAfterDays, 60),
            ...(repeatEvery ? { repeatEveryDays: clamp(repeatEveryDays, 60) } : {}),
          },
        }
      : {}),
  });

  const summary = useMemo(() => {
    const fields = allFields(doc.content);
    const roleIdsWithFields = new Set(fields.map((f) => f.roleId));
    const knownRoleIds = new Set(doc.roles.map((r) => r.id));
    const orphanFields = fields.filter((f) => !knownRoleIds.has(f.roleId)).length;
    const signers = doc.roles
      .filter((r) => roleIdsWithFields.has(r.id))
      .map((role) => {
        const binding = doc.bindings.find((b) => b.roleId === role.id);
        return {
          role,
          email: binding?.email?.trim() ?? '',
          name: binding?.name,
          fieldCount: fields.filter((f) => f.roleId === role.id).length,
        };
      });
    const ready = signers.filter((s) => s.email.includes('@'));
    const missingEmail = signers.filter((s) => !s.email.includes('@'));
    return { signers, ready, missingEmail, orphanFields, totalFields: fields.length };
  }, [doc]);

  const blocked = summary.ready.length === 0;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Send for signature</DialogTitle>
          <DialogDescription>
            The document is rendered to a PDF and each signer below receives a secure signing link,
            in this order. The completed PDF gets a signature certificate page and the platform
            seal.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2">
          {summary.signers.length === 0 && (
            <p className="rounded-md border border-dashed border-border px-3 py-4 text-center text-sm text-muted-foreground">
              No recipient owns a field yet — drop a signature field from the Content panel first.
            </p>
          )}
          {summary.signers.map((signer, i) => (
            <div
              key={signer.role.id}
              className="flex items-center gap-2.5 rounded-md border border-border px-3 py-2"
            >
              <span
                className="flex size-6 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-white"
                style={{ backgroundColor: signer.role.color }}
              >
                {i + 1}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{signer.name || signer.role.name}</p>
                <p className="truncate text-xs text-muted-foreground">
                  {signer.email || 'No email — will be skipped'}
                </p>
              </div>
              <span className="shrink-0 text-xs text-muted-foreground">
                {signer.fieldCount} field{signer.fieldCount === 1 ? '' : 's'}
              </span>
            </div>
          ))}

          {(summary.missingEmail.length > 0 || summary.orphanFields > 0) && (
            <p className="flex items-start gap-1.5 rounded-md bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
              <span>
                {summary.missingEmail.length > 0 &&
                  `${summary.missingEmail.length} recipient${summary.missingEmail.length === 1 ? '' : 's'} with fields ${summary.missingEmail.length === 1 ? 'has' : 'have'} no email and will be skipped. `}
                {summary.orphanFields > 0 &&
                  `${summary.orphanFields} field${summary.orphanFields === 1 ? ' is' : 's are'} assigned to a removed recipient.`}
              </span>
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="send-message">Message to signers (optional)</Label>
          <Textarea
            id="send-message"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            rows={3}
            placeholder="Add a note for the signers…"
          />
        </div>

        {/* Lifecycle settings, sentence-style (the charted automation grammar). */}
        <fieldset className="space-y-2 rounded-lg border border-border p-3">
          <legend className="px-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Lifecycle
          </legend>
          <label className="flex flex-wrap items-center gap-1.5 text-sm">
            <input
              type="checkbox"
              checked={expires}
              onChange={(e) => setExpires(e.target.checked)}
            />
            Expire the request in
            <DayInput
              value={expiresInDays}
              onChange={setExpiresInDays}
              disabled={!expires}
              max={365}
            />
            days.
          </label>
          <label className="flex flex-wrap items-center gap-1.5 text-sm">
            <input type="checkbox" checked={remind} onChange={(e) => setRemind(e.target.checked)} />
            Send the first reminder after
            <DayInput
              value={firstAfterDays}
              onChange={setFirstAfterDays}
              disabled={!remind}
              max={60}
            />
            days,
          </label>
          <label className="ml-6 flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
            <input
              type="checkbox"
              checked={repeatEvery}
              disabled={!remind}
              onChange={(e) => setRepeatEvery(e.target.checked)}
            />
            then repeat every
            <DayInput
              value={repeatEveryDays}
              onChange={setRepeatEveryDays}
              disabled={!remind || !repeatEvery}
              max={60}
            />
            days until signed or expired.
          </label>
        </fieldset>

        <DialogFooter>
          <Button onClick={() => onSend(message, options())} disabled={sending || blocked}>
            <Send className="mr-1.5 size-4" aria-hidden="true" />
            {sending
              ? 'Rendering & sending…'
              : blocked
                ? 'Nothing to send'
                : `Send to ${summary.ready.length} signer${summary.ready.length === 1 ? '' : 's'}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function DayInput({
  value,
  onChange,
  disabled,
  max,
}: {
  value: number;
  onChange: (value: number) => void;
  disabled: boolean;
  max: number;
}) {
  return (
    <input
      type="number"
      min={1}
      max={max}
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(Number(e.target.value))}
      aria-label="Days"
      className="h-7 w-16 rounded-md border border-input bg-transparent px-1.5 text-center text-sm tabular-nums disabled:opacity-50"
    />
  );
}
