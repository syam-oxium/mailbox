import { Result, ok, err } from './result';
import { ValidationError } from './errors';

/** A DNS domain name value object (normalized to lowercase, IDNA-agnostic for now). */
export class DomainName {
  private constructor(readonly value: string) {}

  static parse(input: string): Result<DomainName, ValidationError> {
    const value = input.trim().toLowerCase().replace(/\.$/, '');
    if (value.length === 0 || value.length > 253) {
      return err(new ValidationError('Domain name has invalid length'));
    }
    const labels = value.split('.');
    if (labels.length < 2) {
      return err(new ValidationError('Domain name must have at least two labels'));
    }
    for (const label of labels) {
      if (label.length === 0 || label.length > 63 || !/^[a-z0-9-]+$/.test(label)) {
        return err(new ValidationError(`Invalid domain label: "${label}"`));
      }
      if (label.startsWith('-') || label.endsWith('-')) {
        return err(
          new ValidationError(`Domain label may not start or end with a hyphen: "${label}"`),
        );
      }
    }
    return ok(new DomainName(value));
  }

  equals(other: DomainName): boolean {
    return this.value === other.value;
  }
}
