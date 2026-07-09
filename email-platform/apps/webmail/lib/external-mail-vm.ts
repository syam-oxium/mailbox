import type {
  ExternalAccountView,
  OAuthProviderStatus,
  ProviderPreset,
} from '@email-platform/external-mailbox';
import type {
  ExternalAccountVM,
  ExternalOAuthProviderVM,
  ExternalProviderOptionVM,
} from './external-mail-types';

/**
 * Server-side mappers from external-mailbox service views to the client-safe VMs. Import this only
 * from server code — the service types come from the service package, which client components must
 * never resolve (its adapters pull `node:fs` into the browser bundle).
 */

export function toExternalAccountVM(a: ExternalAccountView): ExternalAccountVM {
  return {
    id: a.id,
    provider: a.provider,
    providerLabel: a.providerLabel,
    authMethod: a.authMethod,
    accountEmail: a.accountEmail,
    displayName: a.displayName,
    color: a.color,
    status: a.status,
    ...(a.error !== undefined ? { error: a.error } : {}),
  };
}

export function toExternalProviderOptionVM(p: ProviderPreset): ExternalProviderOptionVM {
  return {
    provider: p.provider,
    label: p.label,
    ...(p.passwordHint !== undefined ? { passwordHint: p.passwordHint } : {}),
    needsServers: !p.imap || !p.smtp,
  };
}

export function toExternalOAuthProviderVM(p: OAuthProviderStatus): ExternalOAuthProviderVM {
  return { provider: p.provider, label: p.label, configured: p.configured };
}
