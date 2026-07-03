/** Outbound DNS port (stubbed in dev; a real resolver is an adapter swap — Doc-1 §11.1). */
export interface DnsPort {
  txt(name: string): Promise<string[] | undefined>;
}
