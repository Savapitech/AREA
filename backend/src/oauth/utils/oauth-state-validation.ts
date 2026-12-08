import { timingSafeEqual } from 'node:crypto';

/**
 * Validates the OAuth state returned by the provider against
 * the state stored in the initiating browser.
 *
 * Uses a constant-time comparison to avoid leaking information
 * through early string comparison.
 */
export function isValidOAuthState(
  receivedState: unknown,
  cookieState: unknown,
): boolean {
  const pattern = /^[A-Za-z0-9_-]{43}$/;

  if (
    typeof receivedState !== 'string' ||
    typeof cookieState !== 'string' ||
    !pattern.test(receivedState) ||
    !pattern.test(cookieState)
  ) {
    return false;
  }
  const received = Buffer.from(receivedState, 'utf8');
  const expected = Buffer.from(cookieState, 'utf8');

  if (received.length !== expected.length) {
    return false;
  }
  return timingSafeEqual(received, expected);
}
