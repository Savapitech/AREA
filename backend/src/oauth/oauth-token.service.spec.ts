import { BadGatewayException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';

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
    fetchMock = jest.spyOn(globalThis, 'fetch')
      .mockImplementation(async (input, init) => {
        expect(String(input)).toBe(provider.tokenUrl);
        expect(init?.method).toBe('POST');

        const body = new URLSearchParams(String(init?.body));

        const code = body.get('code');
        const verifier = body.get('code_verifier');

        if (
          body.get('grant_type') !== 'authorization_code' ||
          body.get('client_id') !== provider.clientId ||
          body.get('redirect_uri') !== provider.redirectUri ||
          !code ||
          !validCodes.delete(code)
        ) {
          return Response.json(
            { error: 'invalid_grant' },
            { status: 400 },
          );
        }

        if (
          !verifier ||
          generateCodeChallenge(verifier) !== codeChallenge
        ) {
          return Response.json(
            { error: 'invalid_grant' },
            { status: 400 },
          );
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
      service.exchangeCode(
        provider,
        authorizationCode,
        wrongVerifier,
      ),
    ).rejects.toThrow(BadGatewayException);
  });

  /**
   * Verifies that an authorization code cannot be exchanged twice.
   */
  it('rejects an already consumed authorization code', async () => {
    await service.exchangeCode(
      provider,
      authorizationCode,
      codeVerifier,
    );

    await expect(
      service.exchangeCode(
        provider,
        authorizationCode,
        codeVerifier,
      ),
    ).rejects.toThrow(BadGatewayException);
  });

  /**
   * Verifies that PKCE cannot be bypassed.
   */
  it('rejects a missing PKCE verifier', async () => {
    await expect(
      service.exchangeCode(
        provider,
        authorizationCode,
        null,
      ),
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
      service.exchangeCode(
        provider,
        authorizationCode,
        codeVerifier,
      ),
    ).rejects.toThrow('Missing OAuth access token');
  });
});
