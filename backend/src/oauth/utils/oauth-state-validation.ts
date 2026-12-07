import { timingSafeEqual } from "node:crypto";

/**
 * Compares two OAuth states without using a regular string comparison.
 * Both values must have the expected base64url format and length.
 *
 * @param receivedState - State returned by the OAuth provider.
 * @param cookieState - State stored in the initiating browser.
 * @returns Whether both states are identical.
 */

export function isValidOAuthState(receivedState: unknown, cookieState: unknown): boolean {
  const pattern = /^[A-Za-z0-9_-]{43}$/;

  if (typeof receivedState !== 'string' || typeof cookieState !== 'string' || 
     !pattern.test(receivedState) || pattern.test(cookieState)) {
    return false;
  }

  return timingSafeEqual(Buffer.from(receivedState, 'ascii'),
                        Buffer.from(cookieState, 'ascii'),);
}
