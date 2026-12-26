import { BadGatewayException, Injectable } from '@nestjs/common';
import { thirdPartyFetch } from '../common/third-party-fetch';
import {
  OAuthProvider,
  OAuthTokens,
} from './interfaces/oauth-provider.inteface';
import { OAuthReconnectRequiredException } from './exceptions/oauth-reconnect-required.exception';

/**
 * Exchanges OAuth authorization codes for delegated access tokens.
 * Provider-specific endpoints are supplied by the OAuth registry.
 */
@Injectable()
export class OAuthTokenService {
  /**
   * Exchanges an authorization code using the OAuth 2.0 token endpoint.
   *
   * Sends the original PKCE verifier when supported by the provider.
   * Authorization codes and tokens must never be logged.
   */
  async exchangeCode(
    provider: OAuthProvider,
    code: string,
    codeVerifier: string | null,
  ): Promise<OAuthTokens> {
    if (provider.supportsPkce && !codeVerifier) {
      throw new BadGatewayException('Missing PKCE verifier');
    }

    const params: Record<string, string> = {
      grant_type: 'authorization_code',
      code,
      redirect_uri: provider.redirectUri,
    };

    if (provider.supportsPkce && codeVerifier) {
      params.code_verifier = codeVerifier;
    }

    const request = this.buildTokenRequest(provider, params);
    let response: Response;

    try {
      response = await thirdPartyFetch(provider.tokenUrl, {
        method: 'POST',
        headers: request.headers,
        body: request.body,
        redirect: 'error',
      });
    } catch {
      throw new BadGatewayException('OAuth token endpoint unavailable');
    }

    if (!response.ok) {
      throw new BadGatewayException('OAuth token exchange failed');
    }

    let data: unknown;
    try {
      data = await response.json();
    } catch {
      throw new BadGatewayException('Invalid OAuth token response');
    }

    if (
      !data ||
      typeof data !== 'object' ||
      !('access_token' in data) ||
      typeof data.access_token !== 'string' ||
      !data.access_token
    ) {
      throw new BadGatewayException('Missing OAuth access token');
    }

    const tokenData = data as Record<string, unknown>;
    const expiresIn = tokenData.expires_in;
    const expiresAt =
      typeof expiresIn === 'number' &&
      Number.isFinite(expiresIn) &&
      expiresIn > 0
        ? new Date(Date.now() + expiresIn * 1000)
        : null;

    return {
      accessToken: data.access_token,
      refreshToken:
        typeof tokenData.refresh_token === 'string'
          ? tokenData.refresh_token
          : null,
      expiresAt,
      ...(typeof tokenData.scope === 'string'
        ? { grantedScopes: tokenData.scope.split(/\s+/).filter(Boolean) }
        : {}),
    };
  }

  /**
   * Refreshes an OAuth access token using a delegated refresh token.
   *
   * The provider may optionally return a replacement refresh token.
   * Tokens must never be logged.
   *
   * @param provider - OAuth provider configuration.
   * @param refreshToken - Current refresh token.
   * @returns Refreshed OAuth credentials.
   */
  async refreshAccessToken(
    provider: OAuthProvider,
    refreshToken: string,
  ): Promise<OAuthTokens> {
    const request = this.buildTokenRequest(provider, {
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
    });
    let response: Response;

    try {
      response = await thirdPartyFetch(provider.tokenUrl, {
        method: 'POST',
        headers: request.headers,
        body: request.body,
        redirect: 'error',
      });
    } catch {
      throw new BadGatewayException('OAuth token refresh endpoint unavailable');
    }

    if (!response.ok) {
      if (response.status === 400 || response.status === 401) {
        let errorCode: unknown;

        try {
          const errorResponse: unknown = await response.json();

          if (
            errorResponse !== null &&
            typeof errorResponse === 'object' &&
            'error' in errorResponse
          ) {
            errorCode = errorResponse.error;
          }
        } catch {}

        if (errorCode === 'invalid_grant') {
          throw new OAuthReconnectRequiredException();
        }
      }

      throw new BadGatewayException('OAuth token refresh failed');
    }

    let data: unknown;

    try {
      data = await response.json();
    } catch {
      throw new BadGatewayException('Invalid OAuth refresh response');
    }

    if (
      !data ||
      typeof data !== 'object' ||
      !('access_token' in data) ||
      typeof data.access_token !== 'string' ||
      !data.access_token
    ) {
      throw new BadGatewayException('Missing refreshed access token');
    }

    const tokenData = data as Record<string, unknown>;
    const expiresIn = tokenData.expires_in;

    const expiresAt =
      typeof expiresIn === 'number' &&
      Number.isFinite(expiresIn) &&
      expiresIn > 0
        ? new Date(Date.now() + expiresIn * 1000)
        : null;

    return {
      accessToken: data.access_token,
      refreshToken:
        typeof tokenData.refresh_token === 'string'
          ? tokenData.refresh_token
          : null,
      expiresAt,
      ...(typeof tokenData.scope === 'string'
        ? { grantedScopes: tokenData.scope.split(/\s+/).filter(Boolean) }
        : {}),
    };
  }

  /**
   * Builds a token endpoint request the way the provider expects it: the
   * client credentials in the body or in an HTTP Basic header, and a form or
   * JSON body. Providers that declare nothing get the standard form request
   * with the credentials in the body.
   */
  private buildTokenRequest(
    provider: OAuthProvider,
    params: Record<string, string>,
  ): { headers: Record<string, string>; body: string } {
    const headers: Record<string, string> = { Accept: 'application/json' };
    const fields = { ...params };

    if (provider.tokenAuthMethod === 'client_secret_basic') {
      const credentials = Buffer.from(
        `${provider.clientId}:${provider.clientSecret ?? ''}`,
      ).toString('base64');

      headers.Authorization = `Basic ${credentials}`;
    } else {
      fields.client_id = provider.clientId;

      if (provider.clientSecret) {
        fields.client_secret = provider.clientSecret;
      }
    }

    if (provider.tokenRequestFormat === 'json') {
      headers['Content-Type'] = 'application/json';
      return { headers, body: JSON.stringify(fields) };
    }

    headers['Content-Type'] = 'application/x-www-form-urlencoded';
    return { headers, body: new URLSearchParams(fields).toString() };
  }

  /**
   * Revokes a delegated OAuth token at the provider's revocation endpoint.
   *
   * OAuth revocation support is optional. When unsupported, the caller
   * can still remove the local connection.
   *
   * @param provider - OAuth provider configuration.
   * @param token - Token to revoke.
   * @param tokenType - Whether the token is an access or refresh token.
   */
  async revokeToken(
    provider: OAuthProvider,
    token: string,
    tokenType: 'access_token' | 'refresh_token',
  ): Promise<void> {
    if (provider.revokeToken) {
      await provider.revokeToken(token, tokenType);
      return;
    }

    if (!provider.revocationUrl) {
      return;
    }

    const body = new URLSearchParams({
      token,
      token_type_hint: tokenType,
      client_id: provider.clientId,
    });

    if (provider.clientSecret) {
      body.set('client_secret', provider.clientSecret);
    }

    let response: Response;

    try {
      response = await thirdPartyFetch(provider.revocationUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json',
        },
        body: body.toString(),
        redirect: 'error',
      });
    } catch {
      throw new BadGatewayException(
        'OAuth token revocation endpoint unavailable',
      );
    }
    if (!response.ok) {
      throw new BadGatewayException('OAuth token revocation failed');
    }
  }
}
