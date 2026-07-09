import { NotFoundError, PermissionDeniedError } from '@email-platform/domain-core';
import type { Clock, IdGenerator } from '../ports/outbound/ports';
import type { CalendarConnectionRepo, CalendarConnector } from '../ports/outbound/external-ports';
import {
  CONNECTION_COLORS,
  providerLabel,
  type CalendarConnection,
  type CalendarProvider,
  type ExternalCalendarEvent,
} from '../domain/external-calendar';

export interface ExternalCalendarDeps {
  repo: CalendarConnectionRepo;
  connectors: CalendarConnector[];
  ids: IdGenerator;
  clock: Clock;
}

/** Whether a provider is available and set up, for rendering the "Add calendar" menu. */
export interface ProviderStatus {
  provider: CalendarProvider;
  label: string;
  configured: boolean;
}

/**
 * SYS-CAL-009 — manage a user's external calendar connections (Google / Outlook) and pull their
 * events as a read-only overlay. OAuth/HTTP specifics live in {@link CalendarConnector} adapters; this
 * service only orchestrates: begin/complete connect, list, remove, and fan-out event fetches.
 */
export class ExternalCalendarService {
  constructor(private readonly deps: ExternalCalendarDeps) {}

  private connector(provider: CalendarProvider): CalendarConnector {
    const connector = this.deps.connectors.find((c) => c.provider === provider);
    if (!connector) throw new NotFoundError(`no connector for provider ${provider}`);
    return connector;
  }

  /** The providers this build knows about and whether each has credentials configured. */
  providers(): ProviderStatus[] {
    return this.deps.connectors.map((c) => ({
      provider: c.provider,
      label: providerLabel(c.provider),
      configured: c.isConfigured(),
    }));
  }

  isConfigured(provider: CalendarProvider): boolean {
    return this.connector(provider).isConfigured();
  }

  /** Begin an OAuth connect — the provider consent URL to redirect to. Throws if unconfigured. */
  beginConnect(input: { provider: CalendarProvider; state: string; redirectUri: string }): string {
    return this.connector(input.provider).authorizeUrl({
      state: input.state,
      redirectUri: input.redirectUri,
    });
  }

  /** Finish an OAuth connect: exchange the code and persist a connection owned by `ownerEmail`. */
  async completeConnect(input: {
    ownerEmail: string;
    provider: CalendarProvider;
    code: string;
    redirectUri: string;
  }): Promise<CalendarConnection> {
    const { tokens, accountEmail } = await this.connector(input.provider).exchangeCode({
      code: input.code,
      redirectUri: input.redirectUri,
    });
    const existing = await this.deps.repo.listByOwner(input.ownerEmail);
    const color = CONNECTION_COLORS[existing.length % CONNECTION_COLORS.length]!;
    const connection: CalendarConnection = {
      id: this.deps.ids.next('cxn'),
      ownerEmail: input.ownerEmail,
      provider: input.provider,
      accountEmail,
      displayName: accountEmail
        ? `${providerLabel(input.provider)} · ${accountEmail}`
        : providerLabel(input.provider),
      color,
      status: 'connected',
      createdAt: this.deps.clock.now(),
      tokens,
    };
    await this.deps.repo.put(connection);
    return connection;
  }

  listConnections(ownerEmail: string): Promise<CalendarConnection[]> {
    return this.deps.repo.listByOwner(ownerEmail);
  }

  /** Remove a connection the caller owns. Throws if it doesn't exist or belongs to someone else. */
  async removeConnection(input: { ownerEmail: string; id: string }): Promise<void> {
    const conn = await this.deps.repo.get(input.id);
    if (!conn) throw new NotFoundError(`connection ${input.id} not found`);
    if (conn.ownerEmail !== input.ownerEmail) {
      throw new PermissionDeniedError('cannot remove another user’s connection');
    }
    await this.deps.repo.remove(input.id);
  }

  /**
   * Read-only overlay events across all of a user's connections in `[from, to)`. Each connection is
   * pulled independently; a failing pull marks THAT connection `error` (persisted) and contributes no
   * events, so one broken account never breaks the grid. A recovered pull clears the error.
   */
  async overlayEvents(input: {
    ownerEmail: string;
    from: Date;
    to: Date;
  }): Promise<ExternalCalendarEvent[]> {
    const connections = await this.deps.repo.listByOwner(input.ownerEmail);
    const out: ExternalCalendarEvent[] = [];
    for (const conn of connections) {
      try {
        const events = await this.connector(conn.provider).listEvents({
          tokens: conn.tokens,
          from: input.from,
          to: input.to,
        });
        for (const event of events) out.push({ ...event, connectionId: conn.id });
        if (conn.status === 'error') {
          await this.deps.repo.put({ ...conn, status: 'connected', error: undefined });
        }
      } catch (err: unknown) {
        await this.deps.repo.put({
          ...conn,
          status: 'error',
          error: err instanceof Error ? err.message : 'sync failed',
        });
      }
    }
    return out;
  }
}
