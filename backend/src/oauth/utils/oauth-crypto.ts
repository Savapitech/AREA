import { createHash, randomBytes } from 'node:crypto';

/**
 * Generates a random state to protect an OAuth authorization flow.
 * The state is validated when the provider redirects the user back.
 */
export function generateState(): string {
  return randomBytes(32).toString('base64url');
}

/**
 * Generates a random PKCE verifier.
 * The verifier must remain private until the authorization code exchange.
 */
export function generateCodeVerifier(): string {
  return randomBytes(32).toString('base64url');
}

/**
 * Derives the PKCE S256 challenge from a verifier.
 * The challenge is sent to the provider during authorization.
 */
export function generateCodeChallenge(verifier: string): string {
  return createHash('sha256').update(verifier, 'ascii').digest('base64url');
}

/**
 * Hashes an OAuth state before storing it in the database.
 * This prevents the raw state from being exposed in a database dump.
 */
export function hashState(state: string): string {
  return createHash('sha256').update(state, 'ascii').digest('hex');
}
