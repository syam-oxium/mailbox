import { getActor } from '@app/lib/session';
import { platform, ensureSeeded } from '@app/lib/platform';
import { authoringActorFor } from '@app/lib/authoring-actor';
import { sendAuthoredForSignature } from '@app/lib/authoring-bridge';
import { clientContentPatch } from '@app/lib/patch-whitelist';
import { externalOrigin } from '@app/lib/request-origin';
import { isDomainError } from '@app/lib/domain-error';
import type { ContentPatch } from '@email-platform/doc-authoring';

// The render→sign bridge runs in a Route Handler (not a Server Action): it renders the authored
// blocks to a PDF (pdf-lib), creates a signable document, and opens the e-sign request. A route
// handler keeps the potentially large block-document JSON off the Server-Action transport and runs
// in a plain Node context.
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const json = (body: unknown, status: number): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

export async function POST(
  request: Request,
  { params }: { params: { id: string } },
): Promise<Response> {
  await ensureSeeded();
  const actor = getActor();
  if (!actor) return json({ error: 'Unauthenticated' }, 401);

  let body: {
    patch?: ContentPatch;
    message?: string;
    options?: {
      expiresInDays?: number;
      reminders?: { firstAfterDays: number; repeatEveryDays?: number };
    };
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return json({ error: 'Invalid request body' }, 400);
  }

  // Shape-gate only — the documents service validates ranges (assertExpiresInDays & friends).
  const options =
    typeof body.options === 'object' && body.options !== null
      ? {
          expiresInDays:
            typeof body.options.expiresInDays === 'number' ? body.options.expiresInDays : undefined,
          reminders:
            typeof body.options.reminders === 'object' &&
            body.options.reminders !== null &&
            typeof body.options.reminders.firstAfterDays === 'number'
              ? {
                  firstAfterDays: body.options.reminders.firstAfterDays,
                  ...(typeof body.options.reminders.repeatEveryDays === 'number'
                    ? { repeatEveryDays: body.options.reminders.repeatEveryDays }
                    : {}),
                }
              : undefined,
        }
      : {};

  try {
    if (body.patch) {
      // Whitelist: a client payload must never smuggle a `stamp` snapshot (forged e-stamp page).
      await platform.authoring.updateDocument(
        authoringActorFor(actor),
        params.id,
        clientContentPatch(body.patch),
      );
    }
    const result = await sendAuthoredForSignature(actor, params.id, {
      message: typeof body.message === 'string' ? body.message : undefined,
      linkBase: externalOrigin(request),
      expiresInDays: options.expiresInDays,
      reminders: options.reminders,
    });
    return json(
      {
        ok: true,
        signingDocumentId: result.signingDocumentId,
        requestCreated: result.requestCreated,
      },
      200,
    );
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Send failed';
    return json({ error: message }, isDomainError(error) ? 409 : 500);
  }
}
