/**
 * OAuth tokens returned by an external service.
 */
export interface OAuthTokens {
  accessToken: string;
  refreshToken: string | null;
  expiresAt: Date | null;
  grantedScopes?: string[];
}

/**
 * Describes an external OAuth 2.0 provider.
 * Each service declares its endpoints, permissions and PKCE support.
 */
export interface OAuthProvider {
  name: string;

  authorizationUrl: string;
  tokenUrl: string;

  clientId: string;
  clientSecret?: string;

  redirectUri: string;
  scopes: string[];

  supportsPkce: boolean;

  authorizationParams?: Record<string, string>;

  tokenAuthMethod?: 'client_secret_post' | 'client_secret_basic';

  tokenRequestFormat?: 'form' | 'json';

  revocationUrl?: string;
  revokeToken?: (
    token: string,
    tokenType: 'access_token' | 'refresh_token',
  ) => Promise<void>;

  connectionName?: string;
  requireGrantedScopes?: boolean;
}
