import type { OrganizationId, OrgUnitId, UserId } from '@email-platform/domain-core';
import type { User } from '../../domain/user';
import type { OrgUnit } from '../../domain/org-unit';
import type { DomainRegistration } from '../../domain/domain-registration';
import type { Organization } from '../../domain/organization';

export interface Clock {
  now(): Date;
}

/** Mints opaque ids for records that don't carry a branded domain id (e.g. org documents). */
export interface IdGenerator {
  next(prefix?: string): string;
}

export interface UserRepository {
  save(user: User): Promise<void>;
  findById(id: UserId): Promise<User | null>;
  findByEmail(email: string): Promise<User | null>;
  list(): Promise<User[]>;
  countSuperAdmins(): Promise<number>;
}

export interface OrgUnitRepository {
  save(unit: OrgUnit): Promise<void>;
  get(id: OrgUnitId): Promise<OrgUnit | null>;
  all(): Promise<OrgUnit[]>;
}

export interface DomainRepository {
  save(reg: DomainRegistration): Promise<void>;
  get(domain: string): Promise<DomainRegistration | null>;
  all(): Promise<DomainRegistration[]>;
}

/**
 * The deployment's organisations (name, website, signature template, document metadata), keyed by
 * id. The implicit default organisation may be absent until its first save — the service layer
 * materialises it lazily on read.
 */
export interface OrganizationRepository {
  save(org: Organization): Promise<void>;
  get(id: OrganizationId): Promise<Organization | null>;
  all(): Promise<Organization[]>;
  /** Delete one organisation record. No-op if the id is unknown. */
  remove(id: OrganizationId): Promise<void>;
}

/** Opaque blob store for organization document bytes, keyed by the document's id. */
export interface OrgDocumentBlobStore {
  put(id: string, bytes: Uint8Array): Promise<void>;
  get(id: string): Promise<Uint8Array | null>;
  delete(id: string): Promise<void>;
}

/** DNS verifier port — the real adapter queries DNS; the stub checks an in-memory zone. */
export interface DnsVerifierPort {
  hasTxtRecord(name: string, value: string): Promise<boolean>;
  /** All TXT strings published at `name` (each record's chunks joined), or [] on lookup failure. */
  txtRecords(name: string): Promise<string[]>;
  /** All MX records at `name`, or [] on lookup failure. */
  mxRecords(name: string): Promise<Array<{ exchange: string; priority: number }>>;
  /** All NS hosts serving `name`'s zone, or [] on lookup failure. */
  nsRecords(name: string): Promise<string[]>;
}

/** A DKIM keypair: selector, base64 SPKI public key (the `p=` value), and PEM private key. */
export interface DkimKeyPair {
  selector: string;
  publicKey: string;
  privateKey: string;
}

/**
 * Generates DKIM signing keys. The real adapter uses node:crypto; the private key is retained
 * server-side for outbound signing and never leaves the platform.
 */
export interface DkimKeyGeneratorPort {
  generate(selector: string): Promise<DkimKeyPair>;
}
