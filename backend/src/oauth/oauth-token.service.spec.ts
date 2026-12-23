import { BadGatewayException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { OAuthReconnectRequiredException } from './exceptions/oauth-reconnect-required.exception';
import { OAuthTokenService } from './oauth-token.service';
import type { OAuthProvider } from './interfaces/oauth-provider.inteface';
import { generateCodeChallenge } from './utils/oauth-crypto';

const provider: OAuthProvider = {
  name: 'mock',
  authorizationUrl: 'https://mock.example/authorize',
  tokenUrl: 'https://mock.example/token',
  clientId: 'area-mock-client',
  redirectUri: 'http://localhost:4242/oauth/mock/callback',
  scopes: ['profile', 'email'],
  supportsPkce: true,
};

/**
 * Tests the OAuth token exchange using a simulated provider.
 * No external OAuth server or database is required.
 */
describe('OAuthTokenService', () => {
  let service: OAuthTokenService;
  let fetchMock: jest.SpiedFunction<typeof fetch>;

  let authorizationCode: string;
  let codeVerifier: string;
  let codeChallenge: string;

  beforeEach(() => {
    service = new OAuthTokenService();

    authorizationCode = randomBytes(32).toString('base64url');
    codeVerifier = randomBytes(32).toString('base64url');
    codeChallenge = generateCodeChallenge(codeVerifier);

    const validCodes = new Set([authorizationCode]);

    /**
     * Simulates the provider token endpoint.
     * Authorization codes are single-use and PKCE is mandatory.
     */
    fetchMock = jest
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async (input, init) => {
        expect(input).toBe(provider.tokenUrl);
        expect(init?.method).toBe('POST');

        const body = new URLSearchParams(init?.body as string);

        const code = body.get('code');
        const verifier = body.get('code_verifier');

        if (
          body.get('grant_type') !== 'authorization_code' ||
          body.get('client_id') !== provider.clientId ||
          body.get('redirect_uri') !== provider.redirectUri ||
          !code ||
          !validCodes.delete(code)
        ) {
          return Response.json({ error: 'invalid_grant' }, { status: 400 });
        }

        if (!verifier || generateCodeChallenge(verifier) !== codeChallenge) {
          return Response.json({ error: 'invalid_grant' }, { status: 400 });
        }

        return Response.json({
          access_token: 'mock-access-token',
          refresh_token: 'mock-refresh-token',
          token_type: 'Bearer',
          expires_in: 3600,
        });
      });
  });

  afterEach(() => {
    fetchMock.mockRestore();
  });

  /**
   * Verifies that a valid authorization code returns OAuth tokens.
   */
  it('exchanges a valid code for tokens', async () => {
    const tokens = await service.exchangeCode(
      provider,
      authorizationCode,
      codeVerifier,
    );

    expect(tokens.accessToken).toBe('mock-access-token');
    expect(tokens.refreshToken).toBe('mock-refresh-token');
    expect(tokens.expiresAt).toBeInstanceOf(Date);

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  /**
   * Verifies that an invalid PKCE verifier is rejected.
   */
  it('rejects an invalid PKCE verifier', async () => {
    const wrongVerifier = randomBytes(32).toString('base64url');

    await expect(
      service.exchangeCode(provider, authorizationCode, wrongVerifier),
    ).rejects.toThrow(BadGatewayException);
  });

  /**
   * Verifies that an authorization code cannot be exchanged twice.
   */
  it('rejects an already consumed authorization code', async () => {
    await service.exchangeCode(provider, authorizationCode, codeVerifier);

    await expect(
      service.exchangeCode(provider, authorizationCode, codeVerifier),
    ).rejects.toThrow(BadGatewayException);
  });

  /**
   * Verifies that PKCE cannot be bypassed.
   */
  it('rejects a missing PKCE verifier', async () => {
    await expect(
      service.exchangeCode(provider, authorizationCode, null),
    ).rejects.toThrow(BadGatewayException);

    expect(fetchMock).not.toHaveBeenCalled();
  });

  /**
   * Verifies that malformed token responses are rejected.
   */
  it('rejects a response without an access token', async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json({
        refresh_token: 'mock-refresh-token',
      }),
    );

    await expect(
      service.exchangeCode(provider, authorizationCode, codeVerifier),
    ).rejects.toThrow('Missing OAuth access token');
  });

  /**
   * Verifies that an expired token can be refreshed.
   */
  it('refreshes an access token', async () => {
    fetchMock.mockReset();

    fetchMock.mockResolvedValue(
      Response.json({
        access_token: 'new-access-token',
        refresh_token: 'new-refresh-token',
        token_type: 'Bearer',
        expires_in: 3600,
      }),
    );

    const tokens = await service.refreshAccessToken(
      provider,
      'old-refresh-token',
    );

    expect(tokens.accessToken).toBe('new-access-token');
    expect(tokens.refreshToken).toBe('new-refresh-token');
    expect(tokens.expiresAt).toBeInstanceOf(Date);

    const [, options] = fetchMock.mock.calls[0];
    const body = new URLSearchParams(options?.body as string);

    expect(body.get('grant_type')).toBe('refresh_token');
    expect(body.get('refresh_token')).toBe('old-refresh-token');
  });

  /**
   * Verifies that a provider may omit the replacement refresh token.
   */
  it('accepts a refresh response without a new refresh token', async () => {
    fetchMock.mockReset();

    fetchMock.mockResolvedValue(
      Response.json({
        access_token: 'new-access-token',
        expires_in: 3600,
      }),
    );

    const tokens = await service.refreshAccessToken(
      provider,
      'old-refresh-token',
    );

    expect(tokens.accessToken).toBe('new-access-token');
    expect(tokens.refreshToken).toBeNull();
  });

  /**
   * Verifies that the provider can reject an invalid refresh token.
   */
  it('rejects an invalid refresh token', async () => {
    fetchMock.mockReset();

    fetchMock.mockResolvedValue(
      Response.json({ error: 'invalid_grant' }, { status: 400 }),
    );

    await expect(
      service.refreshAccessToken(provider, 'invalid-refresh-token'),
    ).rejects.toThrow(OAuthReconnectRequiredException);
  });

  /**
   * Verifies that tokens can be revoked remotely.
   */
  it('revokes an OAuth refresh token', async () => {
    fetchMock.mockReset();

    fetchMock.mockResolvedValue(new Response(null, { status: 200 }));

    await service.revokeToken(
      {
        ...provider,
        revocationUrl: 'https://mock.example/revoke',
      },
      'refresh-token',
      'refresh_token',
    );

    expect(fetchMock).toHaveBeenCalledWith(
      'https://mock.example/revoke',
      expect.objectContaining({
        method: 'POST',
      }),
    );

    const [, options] = fetchMock.mock.calls[0];
    const body = new URLSearchParams(options?.body as string);

    expect(body.get('token')).toBe('refresh-token');
    expect(body.get('token_type_hint')).toBe('refresh_token');
  });

  /**
   * Verifies that providers without revocation support are handled.
   */
  it('skips remote revocation when unsupported', async () => {
    fetchMock.mockReset();

    await service.revokeToken(provider, 'access-token', 'access_token');

    expect(fetchMock).not.toHaveBeenCalled();
  });

  /**
   * Rejects an invalid refresh grant with a reconnection error.
   */
  it('requires reconnection when the refresh grant is invalid', async () => {
    fetchMock.mockReset();

    fetchMock.mockResolvedValue(
      Response.json(
        {
          error: 'invalid_grant',
          error_description: 'Refresh token revoked',
        },
        { status: 400 },
      ),
    );

    await expect(
      service.refreshAccessToken(provider, 'revoked-refresh-token'),
    ).rejects.toThrow(OAuthReconnectRequiredException);
  });

  /**
   * Keeps provider outages separate from invalid authorization grants.
   */
  it('returns a gateway error when the provider is unavailable', async () => {
    fetchMock.mockReset();

    fetchMock.mockResolvedValue(
      Response.json({ error: 'server_error' }, { status: 503 }),
    );

    await expect(
      service.refreshAccessToken(provider, 'valid-refresh-token'),
    ).rejects.toThrow(BadGatewayException);
  });

  /**
   * Does not classify every HTTP 400 response as an invalid grant.
   */
  it('does not require reconnection for an unrelated OAuth error', async () => {
    fetchMock.mockReset();

    fetchMock.mockResolvedValue(
      Response.json({ error: 'invalid_request' }, { status: 400 }),
    );

    await expect(
      service.refreshAccessToken(provider, 'refresh-token'),
    ).rejects.toThrow(BadGatewayException);
  });

  it('extracts the scopes granted by the provider', async () => {
    fetchMock.mockResolvedValueOnce(Response.json({
      access_token: 'access-token',
      refresh_token: 'refresh-token',
      expires_in: 3600,
      scope: 'https://www.googleapis.com/auth/gmail.modify https://www.googleapis.com/auth/calendar.events',
    }));

    const tokens = await service.exchangeCode(
      provider,
      authorizationCode,
      codeVerifier,
    );

    expect(tokens.grantedScopes).toEqual([
      'https://www.googleapis.com/auth/gmail.modify',
      'https://www.googleapis.com/auth/calendar.events',
    ]);
  });
});
