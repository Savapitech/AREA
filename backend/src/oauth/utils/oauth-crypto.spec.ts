import {
  generateState,
  generateCodeVerifier,
  generateCodeChallenge,
  hashState,
} from './oauth-crypto';

import { isValidOAuthState } from './oauth-state-validation';

/**
 * Tests the cryptographic utilities used by OAuth authorization.
 */
describe('OAuth crypto utilities', () => {
  it('generates a valid random state', () => {
    const state = generateState();

    expect(state).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it('generates different states', () => {
    const first = generateState();
    const second = generateState();

    expect(first).not.toBe(second);
  });

  it('generates a valid PKCE verifier', () => {
    const verifier = generateCodeVerifier();

    expect(verifier).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it('generates different PKCE verifiers', () => {
    expect(generateCodeVerifier()).not.toBe(
      generateCodeVerifier(),
    );
  });

  it('generates a deterministic PKCE challenge', () => {
    const verifier = generateCodeVerifier();

    const first = generateCodeChallenge(verifier);
    const second = generateCodeChallenge(verifier);

    expect(first).toBe(second);
    expect(first).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it('hashes states consistently', () => {
    const state = generateState();

    expect(hashState(state)).toBe(hashState(state));
    expect(hashState(state)).toMatch(/^[a-f0-9]{64}$/);
  });

  it('does not return the raw state as its hash', () => {
    const state = generateState();

    expect(hashState(state)).not.toBe(state);
  });

  it('accepts matching browser states', () => {
    const state = generateState();

    expect(isValidOAuthState(state, state)).toBe(true);
  });

  it('rejects different browser states', () => {
    expect(
      isValidOAuthState(generateState(), generateState()),
    ).toBe(false);
  });

  it('rejects missing states', () => {
    expect(isValidOAuthState(undefined, undefined)).toBe(false);
    expect(isValidOAuthState(null, null)).toBe(false);
  });

  it('rejects malformed states', () => {
    expect(isValidOAuthState('invalid', 'invalid')).toBe(false);
  });
});
