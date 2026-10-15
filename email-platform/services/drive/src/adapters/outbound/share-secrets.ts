import { hashPassword, randomToken, safeEqual, verifyPassword } from '@email-platform/crypto';
import type { ShareSecrets } from '../../ports/outbound/ports';

/**
 * The secrets behind a share link, on the platform's shared crypto helpers. Tokens and unlock
 * grants are 24 bytes from the CSPRNG (192 bits — a link URL is a bearer credential that ends up
 * in chat messages and inboxes, so guessing must be hopeless), and link passwords go through the
 * same async scrypt as account passwords: identical cost parameters, and off the event loop.
 */
export class NodeShareSecrets implements ShareSecrets {
  mintToken(): string {
    return `shr_${randomToken(24)}`;
  }

  mintGrant(): string {
    return randomToken(24);
  }

  hashPassword(password: string): Promise<string> {
    return hashPassword(password);
  }

  verifyPassword(password: string, stored: string): Promise<boolean> {
    return verifyPassword(password, stored);
  }

  /** Replayed grants are compared in constant time; only their length can leak. */
  secretsMatch(a: string, b: string): boolean {
    return safeEqual(a, b);
  }
}
