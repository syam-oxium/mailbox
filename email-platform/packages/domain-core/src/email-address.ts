import { Result, ok, err } from './result';
import { ValidationError } from './errors';
import { DomainName } from './domain-name';

/**
 * RFC-5321-ish email address value object. Deliberately conservative: we normalize case of the
 * domain part, preserve the local part, and reject the obvious malformed/injection cases (the
 * mail path treats all input as adversarial — Doc-1 §12.5).
 */
export class EmailAddress {
  private constructor(
    readonly localPart: string,
    readonly domain: DomainName,
  ) {}

  static parse(input: string): Result<EmailAddress, ValidationError> {
    const value = input.trim();
    if (value.length === 0 || value.length > 254) {
      return err(new ValidationError('Email address has invalid length'));
    }
    // Reject CR/LF to prevent header injection.
    if (/[\r\n\0]/.test(value)) {
      return err(new ValidationError('Email address contains illegal control characters'));
    }
    const at = value.lastIndexOf('@');
    if (at <= 0 || at === value.length - 1) {
      return err(new ValidationError('Email address must contain a local part and a domain'));
    }
    const local = value.slice(0, at);
    const domainPart = value.slice(at + 1);
    if (local.length > 64 || !/^[^\s@]+$/.test(local)) {
      return err(new ValidationError('Email address local part is invalid'));
    }
    const domain = DomainName.parse(domainPart);
    if (!domain.ok) return err(domain.error);
    return ok(new EmailAddress(local, domain.value));
  }

  toString(): string {
    return `${this.localPart}@${this.domain.value}`;
  }

  equals(other: EmailAddress): boolean {
    return this.localPart === other.localPart && this.domain.equals(other.domain);
  }
}
