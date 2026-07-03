'use client';

import { useState } from 'react';
import { Lock, Check, X } from 'lucide-react';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  sanitizeEmailHtml,
} from '@email-platform/ui';

/**
 * Sandboxed quarantine preview (Doc-2 UI-RISK-13): a read-only, sanitised preview of a quarantined
 * message (no script execution), with Deny and Release as clearly distinct, separately-confirmed
 * actions so Deny can never be mistaken for Release.
 */
export function QuarantinePreview({
  subject,
  rawHtml,
  onRelease,
  onDeny,
}: {
  subject: string;
  rawHtml: string;
  onRelease: () => void;
  onDeny: () => void;
}) {
  const [confirming, setConfirming] = useState<'release' | 'deny' | null>(null);
  const clean = sanitizeEmailHtml(rawHtml);

  return (
    <Card className="shadow-card">
      <CardHeader>
        <CardTitle className="text-base">{subject}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <div
          role="region"
          aria-label="Sandboxed message preview (read-only)"
          className="max-h-64 overflow-auto rounded-2xl border border-border bg-secondary/40 p-4 text-sm"
          // Sanitised above (scripts/handlers/embeds removed); read-only preview.
          dangerouslySetInnerHTML={{ __html: clean }}
        />
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Lock className="size-3.5" aria-hidden="true" />
          Preview is read-only and sanitised. Links and scripts are disabled.
        </p>

        <div className="flex flex-wrap gap-2">
          <Button type="button" onClick={() => setConfirming('release')} className="gap-1.5">
            <Check className="size-4" aria-hidden="true" />
            Release to inbox
          </Button>
          <Button
            type="button"
            variant="destructive"
            onClick={() => setConfirming('deny')}
            className="gap-1.5"
          >
            <X className="size-4" aria-hidden="true" />
            Deny (keep blocked)
          </Button>
        </div>

        {confirming ? (
          <div
            role="alertdialog"
            aria-label={`Confirm ${confirming}`}
            className="rounded-2xl border border-border bg-secondary/30 p-4"
          >
            <p className="text-sm">
              {confirming === 'release'
                ? 'Release this message to the recipient’s inbox? Only do this if it is safe.'
                : 'Deny this message? It stays blocked and is not delivered.'}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant={confirming === 'release' ? 'default' : 'destructive'}
                onClick={() => {
                  if (confirming === 'release') onRelease();
                  else onDeny();
                  setConfirming(null);
                }}
              >
                Confirm {confirming === 'release' ? 'release' : 'deny'}
              </Button>
              <Button type="button" size="sm" variant="outline" onClick={() => setConfirming(null)}>
                Cancel
              </Button>
            </div>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
