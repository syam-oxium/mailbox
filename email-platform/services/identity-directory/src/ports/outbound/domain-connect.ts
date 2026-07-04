/**
 * Domain Connect port (SYS-FND-001) — https://www.domainconnect.org
 *
 * Domain Connect is the protocol GoDaddy, Cloudflare, IONOS and others implement so a service can
 * discover, for a given domain, which provider manages its DNS and deep-link (or one-click apply)
 * the records it needs. Discovery is DNS + HTTPS I/O, so it lives behind this port; the real
 * adapter is HttpDomainConnectSettings and the test stub is InMemoryDomainConnectSettings.
 */

/** The subset of a provider's `/v2/<domain>/settings` payload the platform uses. */
export interface DomainConnectSettings {
  /** Provider identifier as published by the provider itself, e.g. 'godaddy.com'. */
  providerId: string;
  /** Human-facing provider name, when the provider publishes one. */
  providerName?: string;
  /** Base URL of the synchronous apply-template UX flow. */
  urlSyncUX?: string;
  /** Base URL of the provider's Domain Connect REST API. */
  urlAPI: string;
  /** Deep link into the provider's control panel for this domain. */
  urlControlPanel?: string;
}

export interface DomainConnectSettingsPort {
  /** Discover the Domain Connect settings for `domain`, or null when unsupported/undiscoverable. */
  fetchSettings(domain: string): Promise<DomainConnectSettings | null>;
  /** Whether the provider hosts our template (providerId/serviceId), enabling one-click apply. */
  checkTemplateSupport(urlAPI: string, providerId: string, serviceId: string): Promise<boolean>;
}
