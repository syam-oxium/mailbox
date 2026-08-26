import type { ContentPatch } from '@email-platform/doc-authoring';

/**
 * Whitelist a CLIENT-supplied editor patch down to the keys the client legitimately edits. The
 * `stamp` snapshot is deliberately excluded: TypeScript types don't exist at runtime, so without
 * this a client could forge an "acquired, non-simulated" e-stamp page by smuggling a `stamp` key
 * into the autosave/send payload. Only the server-side e-stamp flow writes stamps
 * (lib/estamp-snapshot.ts).
 */
export function clientContentPatch(patch: ContentPatch): ContentPatch {
  return {
    title: patch.title,
    content: patch.content,
    variables: patch.variables,
    roles: patch.roles,
    variableValues: patch.variableValues,
    bindings: patch.bindings,
    theme: patch.theme,
  };
}
