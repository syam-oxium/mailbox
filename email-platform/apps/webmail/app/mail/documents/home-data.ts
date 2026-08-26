import type { SignatureRequest } from '@email-platform/documents';
import type { RowBucket, RowRecipient, RowStatus } from './documents-home';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Row status from the signing document's active/latest signature request:
 * pending → waiting, completed/declined/cancelled map through; no request → the caller's
 * fallback ('waiting' for sent authored docs, 'uploaded' for plain e-sign records).
 */
export function statusFromRequest(
  request: SignatureRequest | null,
  fallback: RowStatus,
): RowStatus {
  if (!request) return fallback;
  switch (request.status) {
    case 'pending':
      return 'waiting';
    case 'completed':
      return 'completed';
    case 'declined':
      return 'declined';
    case 'cancelled':
      return 'cancelled';
    default:
      return fallback;
  }
}

/** Signer emails/names in signing order, for the row's recipients summary. */
export function recipientsFromRequest(request: SignatureRequest | null): RowRecipient[] {
  if (!request) return [];
  return [...request.signers]
    .sort((a, b) => a.order - b.order)
    .map((s) => ({ email: s.email, name: s.name ?? null }));
}

/** Date bucket for the TODAY / YESTERDAY / THIS WEEK / EARLIER group headers. */
export function dateBucket(iso: string, now: Date): RowBucket {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return 'earlier';
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  if (then >= startOfToday) return 'today';
  if (then >= startOfToday - DAY_MS) return 'yesterday';
  if (then >= startOfToday - 6 * DAY_MS) return 'week';
  return 'earlier';
}

/** Tiny relative-time label; falls back to a fixed-locale date beyond a week (hydration-safe). */
export function relativeTime(iso: string, now: Date): string {
  const then = new Date(iso);
  if (Number.isNaN(then.getTime())) return iso;
  const minutes = Math.floor(Math.max(0, now.getTime() - then.getTime()) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return then.toLocaleDateString('en-GB', { month: 'short', day: 'numeric', year: 'numeric' });
}
