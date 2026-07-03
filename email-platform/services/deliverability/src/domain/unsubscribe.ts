/**
 * SYS-DEL-007 — One-click unsubscribe (RFC 8058) for promotional mail.
 */
import { ValidationError } from '@email-platform/domain-core';

export interface UnsubscribeHeaders {
  'List-Unsubscribe': string;
  'List-Unsubscribe-Post': string;
}

/** Build the RFC 8058 headers for a promotional message stream. */
export function buildUnsubscribeHeaders(
  unsubscribeUrl: string,
  mailto?: string,
): UnsubscribeHeaders {
  if (!/^https:\/\//.test(unsubscribeUrl)) {
    throw new ValidationError('one-click unsubscribe URL must be HTTPS');
  }
  const targets = mailto ? `<${mailto}>, <${unsubscribeUrl}>` : `<${unsubscribeUrl}>`;
  return {
    'List-Unsubscribe': targets,
    'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
  };
}

/** Validate that an inbound one-click POST conforms to RFC 8058. */
export function isValidOneClickPost(body: string): boolean {
  return body.trim() === 'List-Unsubscribe=One-Click';
}
