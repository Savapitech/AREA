import type { OAuthProvider } from '../interfaces/oauth-provider.inteface';

/**
 * Checks whether a connection grants all required OAuth scopes.
 */
export function hasRequiredScopes(
  provider: OAuthProvider,
  grantedScopes: string[] | null | undefined,
): boolean {
  if (!provider.requireGrantedScopes) {
    return true;
  }

  return provider.scopes.every(
    (scope) => grantedScopes?.includes(scope) === true,
  );
}
