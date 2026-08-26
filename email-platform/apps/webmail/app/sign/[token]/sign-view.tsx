'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
  Label,
  LogoMark,
  Textarea,
} from '@email-platform/ui';
import { CheckCircle2, Download, FileSignature, XCircle } from 'lucide-react';
import { SignaturePad } from '@app/components/signature-pad';

/** Plain, serializable projection of the signer's field specs (from the envelope record). */
export interface SignFieldView {
  id: string;
  label: string;
  type: 'text' | 'date' | 'checkbox' | 'dropdown' | 'radio';
  required: boolean;
  options?: string[];
}

export interface SignViewProps {
  token: string;
  title: string;
  createdBy: string;
  message: string | null;
  requestStatus: 'pending' | 'completed' | 'declined' | 'cancelled';
  signerStatus: 'waiting' | 'pending' | 'signed' | 'declined';
  signerEmail: string;
  signerName: string | null;
  isActive: boolean;
  /** The envelope's offer lapsed — signing is refused server-side too. */
  expired: boolean;
  totalSigners: number;
  signedCount: number;
  fields: SignFieldView[];
}

export function SignView(props: SignViewProps) {
  const router = useRouter();
  const [typedName, setTypedName] = useState(props.signerName ?? '');
  const [signatureImage, setSignatureImage] = useState<string | null>(null);
  const [fieldValues, setFieldValues] = useState<Record<string, string>>({});
  const [declineReason, setDeclineReason] = useState('');
  const [declining, setDeclining] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const setFieldValue = (id: string, value: string) =>
    setFieldValues((prev) => ({ ...prev, [id]: value }));
  const missingRequired = props.fields.filter((f) => {
    if (!f.required) return false;
    const value = fieldValues[f.id]?.trim() ?? '';
    return f.type === 'checkbox' ? value !== 'Yes' : value === '';
  });

  const post = async (body: Record<string, unknown>) => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/sign/${props.token}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? 'Something went wrong.');
        return;
      }
      router.refresh();
    } catch {
      setError('Network error — please try again.');
    } finally {
      setBusy(false);
    }
  };

  const documentUrl = `/api/sign/${props.token}/document`;

  return (
    <div className="min-h-dvh bg-background">
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex max-w-4xl items-center gap-3 px-4 py-3">
          <LogoMark className="size-7" />
          <div className="min-w-0">
            <p className="truncate text-sm font-medium">{props.title}</p>
            <p className="truncate text-xs text-muted-foreground">
              {props.createdBy} requested your signature · {props.signedCount}/{props.totalSigners}{' '}
              signed
            </p>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-6 px-4 py-6">
        <StatusBanner {...props} />

        {props.message && props.requestStatus === 'pending' && (
          <p className="rounded-xl border border-border bg-card p-4 text-sm">“{props.message}”</p>
        )}

        <object
          data={documentUrl}
          type="application/pdf"
          aria-label="Document to sign"
          className="h-[60vh] w-full rounded-xl border border-border bg-muted"
        >
          <div className="flex h-full flex-col items-center justify-center gap-3 p-8 text-center">
            <p className="text-sm text-muted-foreground">
              Your browser can&apos;t preview this PDF inline.
            </p>
            <Button asChild variant="outline">
              <a href={`${documentUrl}?download=1`}>
                <Download className="mr-1.5 size-4" aria-hidden="true" />
                Download the document
              </a>
            </Button>
          </div>
        </object>

        {props.isActive && props.requestStatus === 'pending' && !props.expired && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <FileSignature className="size-4" aria-hidden="true" />
                Sign as {props.signerEmail}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {props.fields.length > 0 && (
                <fieldset className="space-y-3 rounded-lg border border-border p-3">
                  <legend className="px-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Your fields ({props.fields.length})
                  </legend>
                  {props.fields.map((field) => (
                    <SignField
                      key={field.id}
                      field={field}
                      value={fieldValues[field.id] ?? ''}
                      disabled={busy}
                      onChange={(v) => setFieldValue(field.id, v)}
                    />
                  ))}
                </fieldset>
              )}
              <div className="space-y-1.5">
                <Label htmlFor="typed-name">Type your full legal name to consent</Label>
                <Input
                  id="typed-name"
                  value={typedName}
                  onChange={(e) => setTypedName(e.target.value)}
                  placeholder="Jane Q. Signer"
                  disabled={busy}
                  autoComplete="name"
                />
              </div>
              <SignaturePad onChange={setSignatureImage} disabled={busy} />
              {error && (
                <p role="alert" className="text-sm text-destructive">
                  {error}
                </p>
              )}
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  disabled={busy || !typedName.trim() || missingRequired.length > 0}
                  title={
                    missingRequired.length > 0
                      ? `Complete: ${missingRequired.map((f) => f.label).join(', ')}`
                      : undefined
                  }
                  onClick={() =>
                    post({
                      action: 'sign',
                      typedName,
                      ...(signatureImage ? { signatureImage } : {}),
                      ...(Object.keys(fieldValues).length > 0 ? { fieldValues } : {}),
                    })
                  }
                >
                  <CheckCircle2 className="mr-1.5 size-4" aria-hidden="true" />
                  {busy
                    ? 'Signing…'
                    : missingRequired.length > 0
                      ? `${missingRequired.length} required field${missingRequired.length === 1 ? '' : 's'} left`
                      : 'Agree & sign'}
                </Button>
                {!declining ? (
                  <Button variant="ghost" disabled={busy} onClick={() => setDeclining(true)}>
                    Decline to sign
                  </Button>
                ) : (
                  <div className="flex w-full flex-col gap-2 sm:flex-row">
                    <Textarea
                      value={declineReason}
                      onChange={(e) => setDeclineReason(e.target.value)}
                      placeholder="Reason (optional)"
                      rows={1}
                      className="flex-1"
                      disabled={busy}
                    />
                    <Button
                      variant="outline"
                      disabled={busy}
                      className="text-destructive"
                      onClick={() => post({ action: 'decline', reason: declineReason })}
                    >
                      <XCircle className="mr-1.5 size-4" aria-hidden="true" />
                      Confirm decline
                    </Button>
                  </div>
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                By clicking “Agree &amp; sign” you consent to sign this document electronically.
                Your typed name, the time, and your network address are recorded on the signature
                certificate.
              </p>
            </CardContent>
          </Card>
        )}
      </main>
    </div>
  );
}

function SignField({
  field,
  value,
  disabled,
  onChange,
}: {
  field: SignFieldView;
  value: string;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  const label = (
    <Label htmlFor={`field-${field.id}`}>
      {field.label}
      {field.required && <span className="text-destructive"> *</span>}
    </Label>
  );
  switch (field.type) {
    case 'checkbox':
      return (
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={value === 'Yes'}
            disabled={disabled}
            onChange={(e) => onChange(e.target.checked ? 'Yes' : 'No')}
          />
          {field.label}
          {field.required && <span className="text-destructive">*</span>}
        </label>
      );
    case 'radio':
      return (
        <fieldset className="space-y-1">
          <legend className="text-sm font-medium">
            {field.label}
            {field.required && <span className="text-destructive"> *</span>}
          </legend>
          {(field.options ?? []).map((option) => (
            <label key={option} className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                name={`field-${field.id}`}
                checked={value === option}
                disabled={disabled}
                onChange={() => onChange(option)}
              />
              {option}
            </label>
          ))}
        </fieldset>
      );
    case 'dropdown':
      return (
        <div className="space-y-1.5">
          {label}
          <select
            id={`field-${field.id}`}
            value={value}
            disabled={disabled}
            onChange={(e) => onChange(e.target.value)}
            className="h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm"
          >
            <option value="">Select…</option>
            {(field.options ?? []).map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </div>
      );
    case 'date':
      return (
        <div className="space-y-1.5">
          {label}
          <Input
            id={`field-${field.id}`}
            type="date"
            value={value}
            disabled={disabled}
            onChange={(e) => onChange(e.target.value)}
            className="w-56"
          />
        </div>
      );
    default:
      return (
        <div className="space-y-1.5">
          {label}
          <Input
            id={`field-${field.id}`}
            value={value}
            disabled={disabled}
            onChange={(e) => onChange(e.target.value)}
            maxLength={2000}
          />
        </div>
      );
  }
}

function StatusBanner(props: SignViewProps) {
  if (props.requestStatus === 'completed') {
    return (
      <Alert>
        <CheckCircle2 className="size-4 text-emerald-500" aria-hidden="true" />
        <AlertTitle>All signed</AlertTitle>
        <AlertDescription>
          Everyone has signed. The document below is the final sealed copy — it includes the
          signature certificate page.{' '}
          <a className="underline" href={`/api/sign/${props.token}/document?download=1`}>
            Download it
          </a>{' '}
          for your records.
        </AlertDescription>
      </Alert>
    );
  }
  if (props.requestStatus === 'declined') {
    return (
      <Alert>
        <XCircle className="size-4 text-red-500" aria-hidden="true" />
        <AlertTitle>Signing stopped</AlertTitle>
        <AlertDescription>A signer declined, so this request is closed.</AlertDescription>
      </Alert>
    );
  }
  if (props.requestStatus === 'cancelled') {
    return (
      <Alert>
        <XCircle className="size-4 text-red-500" aria-hidden="true" />
        <AlertTitle>Request cancelled</AlertTitle>
        <AlertDescription>The sender cancelled this signature request.</AlertDescription>
      </Alert>
    );
  }
  if (props.expired) {
    return (
      <Alert>
        <XCircle className="size-4 text-amber-500" aria-hidden="true" />
        <AlertTitle>This request has expired</AlertTitle>
        <AlertDescription>
          The signing window closed before everyone signed. Ask the sender to send a new request.
        </AlertDescription>
      </Alert>
    );
  }
  if (props.signerStatus === 'signed') {
    return (
      <Alert>
        <CheckCircle2 className="size-4 text-emerald-500" aria-hidden="true" />
        <AlertTitle>You&apos;ve signed</AlertTitle>
        <AlertDescription>
          Waiting on the remaining signer{props.totalSigners - props.signedCount === 1 ? '' : 's'} —
          you&apos;ll get the sealed copy by email once everyone has signed.
        </AlertDescription>
      </Alert>
    );
  }
  if (!props.isActive) {
    return (
      <Alert>
        <FileSignature className="size-4" aria-hidden="true" />
        <AlertTitle>Not your turn yet</AlertTitle>
        <AlertDescription>
          Signers sign in order. We&apos;ll email you when it&apos;s your turn.
        </AlertDescription>
      </Alert>
    );
  }
  return null;
}
