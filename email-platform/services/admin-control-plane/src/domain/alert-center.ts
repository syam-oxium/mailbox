/**
 * Reporting + alert center (Doc-1 SYS-WAM-004): classify operational/security events, route critical
 * alerts (risky-allowlist phishing, spoofing, suspicious admin actions) to owners, surface admin
 * email alerts, and mark which events are exported to the analytics warehouse.
 */

export type AlertKind =
  | 'risky-allowlist-phishing'
  | 'spoofing-detected'
  | 'suspicious-admin-action'
  | 'deliverability-degraded'
  | 'quota-warning'
  | 'info';

export type AlertSeverity = 'critical' | 'warning' | 'info';

export interface AlertEvent {
  id: string;
  kind: AlertKind;
  message: string;
  at: number;
}

export interface RoutedAlert extends AlertEvent {
  severity: AlertSeverity;
  owners: string[];
  emailAdmins: boolean;
  exportToWarehouse: boolean;
}

const CRITICAL_KINDS: AlertKind[] = [
  'risky-allowlist-phishing',
  'spoofing-detected',
  'suspicious-admin-action',
];

export function severityFor(kind: AlertKind): AlertSeverity {
  if (CRITICAL_KINDS.includes(kind)) return 'critical';
  if (kind === 'deliverability-degraded' || kind === 'quota-warning') return 'warning';
  return 'info';
}

export interface OwnerRouting {
  /** Map of alert kind → owner contacts responsible for it. */
  ownersByKind: Partial<Record<AlertKind, string[]>>;
  fallbackOwners: string[];
}

export function routeAlert(event: AlertEvent, routing: OwnerRouting): RoutedAlert {
  const severity = severityFor(event.kind);
  const owners = routing.ownersByKind[event.kind] ?? routing.fallbackOwners;
  return {
    ...event,
    severity,
    owners,
    emailAdmins: severity === 'critical',
    exportToWarehouse: true, // all events are exported to analytics
  };
}

export interface AlertReport {
  total: number;
  critical: number;
  warning: number;
  routed: RoutedAlert[];
}

export function buildAlertReport(events: AlertEvent[], routing: OwnerRouting): AlertReport {
  const routed = events.map((e) => routeAlert(e, routing));
  return {
    total: routed.length,
    critical: routed.filter((r) => r.severity === 'critical').length,
    warning: routed.filter((r) => r.severity === 'warning').length,
    routed,
  };
}
