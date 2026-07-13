'use client';

import { useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  cn,
} from '@email-platform/ui';
import { Landmark, Stamp } from 'lucide-react';
// Pure domain only — subpath imports keep node-only adapter code out of the client bundle.
import { calculateStampDuty } from '@email-platform/e-stamping/domain/duty';
import {
  STAMP_DOCUMENT_TYPES,
  type StampDocumentType,
} from '@email-platform/e-stamping/domain/stamp';

const STATES: { code: string; name: string }[] = [
  { code: 'KL', name: 'Kerala' },
  { code: 'KA', name: 'Karnataka' },
  { code: 'TN', name: 'Tamil Nadu' },
  { code: 'MH', name: 'Maharashtra' },
  { code: 'DL', name: 'Delhi' },
  { code: 'TS', name: 'Telangana' },
  { code: 'GJ', name: 'Gujarat' },
  { code: 'UP', name: 'Uttar Pradesh' },
  { code: 'WB', name: 'West Bengal' },
  { code: 'RJ', name: 'Rajasthan' },
];

const TYPE_LABEL: Record<StampDocumentType, string> = {
  CONTRACT: 'Contract',
  AGREEMENT: 'Agreement',
  DEED: 'Deed',
  AFFIDAVIT: 'Affidavit',
  MOU: 'MOU',
  INVOICE: 'Invoice',
  RECEIPT: 'Receipt',
  OTHER: 'Other',
};

/**
 * The "E-stamped agreement" starting-page option (SYS-EST-003/004): collects the e-stamp details —
 * document type, state, duty (auto-suggested from the transaction value) — or the user's existing
 * e-stamp certificate PDF, then creates the stamped document and opens the editor.
 */
export function EStampDialog({ trigger }: { trigger: React.ReactNode }) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);

  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<'acquire' | 'upload'>('acquire');
  const [title, setTitle] = useState('');
  const [documentType, setDocumentType] = useState<StampDocumentType>('AGREEMENT');
  const [state, setState] = useState('KL');
  const [transactionValue, setTransactionValue] = useState('');
  const [stampValue, setStampValue] = useState('');
  const [parties, setParties] = useState('');
  const [certificateNumber, setCertificateNumber] = useState('');
  const [hasFile, setHasFile] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const suggestedDuty = useMemo(() => {
    const value = Number(transactionValue);
    if (!transactionValue.trim() || !Number.isFinite(value) || value < 0) return null;
    try {
      return calculateStampDuty(documentType, value, state);
    } catch {
      return null;
    }
  }, [documentType, transactionValue, state]);

  const effectiveDuty = stampValue.trim() ? Number(stampValue) : suggestedDuty;

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const form = new FormData();
      form.set('title', title.trim() || 'E-stamped agreement');
      form.set('documentType', documentType);
      form.set('payableState', state);
      form.set('parties', parties);
      if (transactionValue.trim()) form.set('transactionValue', transactionValue.trim());
      if (stampValue.trim()) form.set('stampValue', stampValue.trim());
      else if (suggestedDuty !== null) form.set('stampValue', String(suggestedDuty));
      if (mode === 'upload') {
        const file = fileRef.current?.files?.[0];
        if (!file) {
          setError('Choose your e-stamp certificate PDF.');
          setBusy(false);
          return;
        }
        form.set('file', file);
        form.set('certificateNumber', certificateNumber);
      }
      const res = await fetch('/api/documents/authoring/estamp', { method: 'POST', body: form });
      const body = (await res.json()) as { id?: string; error?: string };
      if (!res.ok || !body.id) {
        setError(body.error ?? 'Could not create the e-stamped document.');
        return;
      }
      setOpen(false);
      router.push(`/mail/documents/editor/${body.id}`);
    } catch {
      setError('Network error — check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  const canSubmit =
    !busy &&
    (mode === 'acquire'
      ? effectiveDuty !== null && Number.isFinite(effectiveDuty) && effectiveDuty > 0
      : hasFile && certificateNumber.trim().length > 0 && stampValue.trim().length > 0);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <span onClick={() => setOpen(true)}>{trigger}</span>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Stamp className="size-5" aria-hidden="true" />
            E-stamped agreement
          </DialogTitle>
          <DialogDescription>
            The e-stamp becomes the first page of the rendered agreement and travels through the
            signing pipeline. Acquire a stamp, or upload the e-stamp certificate you already hold.
          </DialogDescription>
        </DialogHeader>

        <div
          className="flex gap-1 rounded-lg bg-muted p-1"
          role="tablist"
          aria-label="Stamp source"
        >
          {(
            [
              ['acquire', 'Acquire e-stamp'],
              ['upload', 'I have an e-stamp PDF'],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              role="tab"
              aria-selected={mode === value}
              onClick={() => setMode(value)}
              className={cn(
                'flex-1 rounded-md px-3 py-1.5 text-sm transition-colors',
                mode === value ? 'bg-card font-medium shadow-soft' : 'text-muted-foreground',
              )}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="est-title">Agreement title</Label>
            <Input
              id="est-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Service Agreement 2026"
              disabled={busy}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="est-type">Document type</Label>
              <select
                id="est-type"
                value={documentType}
                onChange={(e) => setDocumentType(e.target.value as StampDocumentType)}
                disabled={busy}
                className="h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm"
              >
                {STAMP_DOCUMENT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {TYPE_LABEL[t]}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="est-state">State (duty payable to)</Label>
              <select
                id="est-state"
                value={state}
                onChange={(e) => setState(e.target.value)}
                disabled={busy}
                className="h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm"
              >
                {STATES.map((s) => (
                  <option key={s.code} value={s.code}>
                    {s.name} ({s.code})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {mode === 'acquire' && (
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="est-txn">Transaction value (₹)</Label>
                <Input
                  id="est-txn"
                  type="number"
                  min={0}
                  value={transactionValue}
                  onChange={(e) => setTransactionValue(e.target.value)}
                  placeholder="250000"
                  disabled={busy}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="est-duty">Stamp duty (₹)</Label>
                <Input
                  id="est-duty"
                  type="number"
                  min={1}
                  value={stampValue}
                  onChange={(e) => setStampValue(e.target.value)}
                  placeholder={suggestedDuty !== null ? String(suggestedDuty) : 'e.g. 500'}
                  disabled={busy}
                />
                {suggestedDuty !== null && !stampValue.trim() && (
                  <p className="flex items-center gap-1 text-xs text-muted-foreground">
                    <Landmark className="size-3" aria-hidden="true" />
                    Suggested duty ({state} slab): ₹{suggestedDuty}
                  </p>
                )}
              </div>
            </div>
          )}

          {mode === 'upload' && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="est-cert">e-Stamp certificate number</Label>
                  <Input
                    id="est-cert"
                    value={certificateNumber}
                    onChange={(e) => setCertificateNumber(e.target.value)}
                    placeholder="IN-KL/2026/000123"
                    disabled={busy}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="est-duty-up">Stamp duty paid (₹)</Label>
                  <Input
                    id="est-duty-up"
                    type="number"
                    min={1}
                    value={stampValue}
                    onChange={(e) => setStampValue(e.target.value)}
                    placeholder="500"
                    disabled={busy}
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="est-file">e-Stamp certificate document (PDF)</Label>
                <Input
                  id="est-file"
                  ref={fileRef}
                  type="file"
                  accept="application/pdf"
                  onChange={(e) => setHasFile((e.target.files?.length ?? 0) > 0)}
                  disabled={busy}
                  className="cursor-pointer"
                />
                <p className="text-xs text-muted-foreground">
                  Its pages are placed ahead of the agreement in the final PDF.
                </p>
              </div>
            </>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="est-parties">Parties (comma-separated)</Label>
            <Input
              id="est-parties"
              value={parties}
              onChange={(e) => setParties(e.target.value)}
              placeholder="Acme Inc, Globex Corporation"
              disabled={busy}
            />
          </div>

          {error && (
            <p
              role="alert"
              className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive"
            >
              {error}
            </p>
          )}

          <Button onClick={submit} disabled={!canSubmit} className="w-full">
            <Stamp className="mr-1.5 size-4" aria-hidden="true" />
            {busy
              ? 'Preparing e-stamp…'
              : mode === 'acquire'
                ? `Acquire e-stamp${effectiveDuty ? ` (₹${effectiveDuty})` : ''} & create`
                : 'Attach e-stamp & create'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
