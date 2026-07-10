import { can } from '@email-platform/authn';
import { normalizeEmail, type DocumentActor } from '@email-platform/documents';
import { platform } from './platform';
import { getActor, type Actor } from './session';

/**
 * Maps the session actor onto the documents service's actor model: `documents.manage` (delegated
 * admin / super admin) grants the org-wide override on every document. The email is normalized
 * HERE, at the boundary — registered emails can have mixed-case local parts, and every raw
 * comparison downstream (owner badge, "my turn" approval gate, lock-holder check) depends on it.
 */
export function documentActor(actor: Actor): DocumentActor {
  return { email: normalizeEmail(actor.email), canManageAll: can(actor.roles, 'documents.manage') };
}

/** The request's documents actor — falls back to the demo owner (no override) when signed out. */
export function currentDocumentActor(): DocumentActor {
  const actor = getActor();
  return actor ? documentActor(actor) : { email: normalizeEmail(platform.owner) };
}
