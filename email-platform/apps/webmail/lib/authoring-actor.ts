import type { Actor as AuthoringActor } from '@email-platform/doc-authoring';
import { documentActor } from './documents-actor';
import { getActor, type Actor } from './session';
import { platform } from './platform';

/** Session actor → authoring actor; the org-wide override mirrors `documents.manage`. */
export function authoringActorFor(actor: Actor): AuthoringActor {
  return { email: actor.email, canManageAll: documentActor(actor).canManageAll };
}

/** The request's authoring actor — falls back to the demo owner when signed out. */
export function currentAuthoringActor(): AuthoringActor {
  const actor = getActor();
  return actor ? authoringActorFor(actor) : { email: platform.owner };
}
