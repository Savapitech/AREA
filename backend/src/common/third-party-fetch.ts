/** Longest wait for a third party call. */
export const THIRD_PARTY_TIMEOUT_MS = 10_000;

/**
 * fetch() for the calls to third parties, with a timeout that cannot be
 * forgotten: the lint refuses a bare fetch() everywhere else. A signal given
 * by the caller still works, the first of the two aborts the call.
 */
export function thirdPartyFetch(
  url: string | URL,
  init: RequestInit = {},
): Promise<Response> {
  const timeout = AbortSignal.timeout(THIRD_PARTY_TIMEOUT_MS);
  // oxlint-disable-next-line no-restricted-globals
  return fetch(url, {
    ...init,
    signal: init.signal ? AbortSignal.any([init.signal, timeout]) : timeout,
  });
}
