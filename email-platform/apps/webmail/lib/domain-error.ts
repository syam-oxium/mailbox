import { DomainError } from '@email-platform/domain-core';

/** The stable machine-readable codes DomainError subclasses carry. */
const DOMAIN_CODES = new Set(['VALIDATION', 'NOT_FOUND', 'CONFLICT', 'PERMISSION_DENIED']);

/**
 * `instanceof DomainError` is NOT reliable at route boundaries: domain files import
 * `@email-platform/domain-core/errors` (to keep node:crypto out of client bundles) while
 * application layers import the package index, so webpack holds TWO class instances. Match the
 * stable `code` instead — exact codes only, so Node system errors (ENOENT et al) never
 * masquerade as domain errors.
 */
export function isDomainError(error: unknown): error is DomainError {
  if (error instanceof DomainError) return true;
  return (
    error instanceof Error && DOMAIN_CODES.has(String((error as { code?: unknown }).code ?? ''))
  );
}
