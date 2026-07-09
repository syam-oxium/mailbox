/**
 * Serializable view models shared between the calendar server page and its client views. Every Date
 * from the calendar service is flattened to an ISO string here so the payload crosses the server →
 * client boundary cleanly (Next serializes props as JSON). `EventVM` is the exact shape the sibling
 * <EventEditor/> consumes, so it lives here and is re-exported to keep a single source of truth.
 */
import type { EventVM } from './event-editor';

export type { EventVM };

/** One expanded occurrence in the visible window. `start`/`end` are ISO strings for THIS instance. */
export interface OccurrenceVM {
  /** Stable per-occurrence key: event id + this instance's start (a recurring event repeats ids). */
  key: string;
  start: string;
  end: string;
  event: EventVM;
}

/** A calendar shown in the left rail. Colour is a CSS variable class fragment (see CALENDAR_COLORS). */
export interface CalendarVM {
  id: string;
  name: string;
  color: string;
}

export type CalendarProviderVM = 'google' | 'outlook';

/** A connected external calendar (Google / Outlook) as shown in the left rail. No tokens cross here. */
export interface CalendarConnectionVM {
  /** The overlay calendar id used for grid filtering: `ext:<connectionId>`. */
  calendarId: string;
  connectionId: string;
  provider: CalendarProviderVM;
  accountEmail: string;
  displayName: string;
  color: string;
  status: 'connected' | 'error';
  error?: string;
}

/** Whether a provider is available on this deployment and has credentials configured. */
export interface ProviderStatusVM {
  provider: CalendarProviderVM;
  label: string;
  configured: boolean;
}

/** A transient banner shown after returning from the OAuth connect flow (success or failure). */
export interface CalendarNoticeVM {
  kind: 'success' | 'error';
  text: string;
}
