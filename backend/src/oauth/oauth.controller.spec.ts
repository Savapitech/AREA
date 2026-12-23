import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import { OauthController } from './oauth.controller';
import { OauthService } from './oauth.service';
import { ConfigService } from '@nestjs/config';
import type { Request, Response } from 'express';

const USER_ID = 'user-123';
const STATE = 'a'.repeat(43);
const TICKET = 't'.repeat(43);
const CODE = 'authorization-code';
const VERIFIER = 'b'.repeat(43);

/**
 * Tests OAuth controller behavior without starting an HTTP server.
 */
describe('OAuthController', () => {
  let controller: OauthController;

  const oauthService = {
    connect: jest.fn(),
    createMobileStartTicket: jest.fn(),
    startMobileConnection: jest.fn(),
    getProvider: jest.fn(),
    consumeState: jest.fn(),
    completeConnection: jest.fn(),
    disconnectService: jest.fn(),
    listConnections: jest.fn(),
  };

  const response = {
    cookie: jest.fn(),
    clearCookie: jest.fn(),
  };

  beforeEach(() => {
    jest.clearAllMocks();

    oauthService.connect.mockResolvedValue({
      authorizationUrl: 'https://mock.example/authorize',
      state: STATE,
      codeVerifier: VERIFIER,
    });

    oauthService.createMobileStartTicket.mockResolvedValue(TICKET);

    oauthService.startMobileConnection.mockResolvedValue({
      authorizationUrl: 'https://mock.example/authorize',
      state: STATE,
      codeVerifier: VERIFIER,
    });

    oauthService.getProvider.mockReturnValue({
      name: 'mock',
      supportsPkce: true,
    });

    oauthService.consumeState.mockResolvedValue({
      userId: USER_ID,
      serviceName: 'mock',
      encryptedCodeVerifier: null,
      client: 'web',
    });

    oauthService.completeConnection.mockResolvedValue(undefined);

    const config = {
      getOrThrow: (key: string) =>
        key === 'API_URL' ? 'http://localhost:3000' : 'http://localhost:5173',
      get: (key: string) =>
        key === 'MOBILE_OAUTH_REDIRECT_URL'
          ? 'area://oauth/callback'
          : undefined,
    };
    controller = new OauthController(
      oauthService as unknown as OauthService,
      config as unknown as ConfigService,
    );
  });

  /**
   * Builds a request containing an authenticated AREA user.
   */
  function authenticatedRequest(): Request {
    return {
      user: {
        id: USER_ID,
        email: 'user@area.dev',
      },
    } as unknown as Request;
  }

  /**
   * Builds a callback request containing OAuth security cookies.
   */
  function callbackRequest(
    state: string = STATE,
    verifier: string = VERIFIER,
    extraCookies: Record<string, string> = {},
  ): Request {
    return {
      cookies: {
        area_oauth_state: state,
        area_oauth_pkce: verifier,
        ...extraCookies,
      },
    } as unknown as Request;
  }

  it('starts an OAuth connection for the authenticated user', async () => {
    const result = await controller.connect(
      'mock',
      authenticatedRequest() as never,
      response as unknown as Response,
    );

    expect(oauthService.connect).toHaveBeenCalledWith(USER_ID, 'mock', 'web');

    expect(result).toEqual({
      authorizationUrl: 'https://mock.example/authorize',
    });
  });

  it('sets HttpOnly cookies for the authorization flow', async () => {
    await controller.connect(
      'mock',
      authenticatedRequest() as never,
      response as unknown as Response,
    );

    expect(response.cookie).toHaveBeenCalledWith(
      'area_oauth_state',
      STATE,
      expect.objectContaining({
        httpOnly: true,
        sameSite: 'lax',
        path: '/oauth/mock/callback',
      }),
    );

    expect(response.cookie).toHaveBeenCalledWith(
      'area_oauth_pkce',
      VERIFIER,
      expect.objectContaining({
        httpOnly: true,
      }),
    );
  });

  it('returns a single-use browser start URL for mobile connections without setting API cookies', async () => {
    const result = await controller.connect(
      'mock',
      authenticatedRequest() as never,
      response as unknown as Response,
      'mobile',
    );

    expect(oauthService.createMobileStartTicket).toHaveBeenCalledWith(
      USER_ID,
      'mock',
    );
    expect(oauthService.connect).not.toHaveBeenCalled();
    expect(response.cookie).not.toHaveBeenCalled();
    expect(result).toEqual({
      authorizationUrl: `http://localhost:3000/oauth/mock/start?ticket=${TICKET}`,
    });
  });

  it('rejects an unsupported client parameter on connect', async () => {
    await expect(
      controller.connect(
        'mock',
        authenticatedRequest() as never,
        response as unknown as Response,
        'desktop',
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('redeems a mobile start ticket, sets browser cookies, and redirects to the provider', async () => {
    const result = await controller.start(
      'mock',
      TICKET,
      response as unknown as Response,
    );

    expect(oauthService.startMobileConnection).toHaveBeenCalledWith(
      TICKET,
      'mock',
    );
    expect(response.cookie).toHaveBeenCalledWith(
      'area_oauth_state',
      STATE,
      expect.objectContaining({
        httpOnly: true,
        sameSite: 'lax',
        path: '/oauth/mock/callback',
      }),
    );
    expect(response.cookie).toHaveBeenCalledWith(
      'area_oauth_pkce',
      VERIFIER,
      expect.objectContaining({
        httpOnly: true,
      }),
    );
    expect(response.cookie).toHaveBeenCalledWith(
      'area_oauth_client',
      'mobile',
      expect.objectContaining({
        httpOnly: true,
        path: '/oauth/mock/callback',
      }),
    );
    expect(result).toEqual({
      url: 'https://mock.example/authorize',
    });
  });

  it('redirects to the mobile deep link with error=oauth when the start ticket is missing or invalid', async () => {
    await expect(
      controller.start('mock', undefined, response as unknown as Response),
    ).resolves.toEqual({
      url: 'area://oauth/callback?error=oauth',
    });

    oauthService.startMobileConnection.mockRejectedValueOnce(
      new BadRequestException('Invalid or expired OAuth ticket'),
    );

    await expect(
      controller.start('mock', 'invalid', response as unknown as Response),
    ).resolves.toEqual({
      url: 'area://oauth/callback?error=oauth',
    });
  });

  it('validates a callback and completes the connection', async () => {
    const result = await controller.callback(
      'mock',
      CODE,
      STATE,
      undefined,
      callbackRequest(),
      response as unknown as Response,
    );

    expect(oauthService.consumeState).toHaveBeenCalledWith(STATE, 'mock');

    expect(oauthService.completeConnection).toHaveBeenCalledWith(
      USER_ID,
      'mock',
      CODE,
      VERIFIER,
    );

    expect(result).toMatchObject({
      url: 'http://localhost:5173/services?connected=mock',
    });
  });

  it('redirects a completed mobile callback to the mobile deep link and clears all cookies', async () => {
    oauthService.consumeState.mockResolvedValueOnce({
      userId: USER_ID,
      serviceName: 'mock',
      encryptedCodeVerifier: null,
      client: 'mobile',
    });

    const result = await controller.callback(
      'mock',
      CODE,
      STATE,
      undefined,
      callbackRequest(STATE, VERIFIER, { area_oauth_client: 'mobile' }),
      response as unknown as Response,
    );

    expect(result).toEqual({
      url: 'area://oauth/callback?connected=mock',
    });
    expect(response.clearCookie).toHaveBeenCalledWith('area_oauth_client', {
      path: '/oauth/mock/callback',
    });
  });

  it('redirects a rejected mobile callback to the mobile deep link and consumes the cancelled state', async () => {
    oauthService.consumeState.mockResolvedValueOnce({
      userId: USER_ID,
      serviceName: 'mock',
      encryptedCodeVerifier: null,
      client: 'mobile',
    });

    const result = await controller.callback(
      'mock',
      undefined,
      STATE,
      'access_denied',
      callbackRequest(STATE, VERIFIER, { area_oauth_client: 'mobile' }),
      response as unknown as Response,
    );

    expect(oauthService.consumeState).toHaveBeenCalledWith(STATE, 'mock');
    expect(oauthService.completeConnection).not.toHaveBeenCalled();
    expect(result).toEqual({
      url: 'area://oauth/callback?error=oauth',
    });
  });

  it('rejects a callback with an invalid browser state', async () => {
    expect(
      await controller.callback(
        'mock',
        CODE,
        STATE,
        undefined,
        callbackRequest('c'.repeat(43)),
        response as unknown as Response,
      ),
    ).toEqual({ url: 'http://localhost:5173/services?error=oauth' });

    expect(oauthService.consumeState).not.toHaveBeenCalled();
    expect(oauthService.completeConnection).not.toHaveBeenCalled();
  });

  it('rejects a callback without an authorization code', async () => {
    expect(
      await controller.callback(
        'mock',
        undefined,
        STATE,
        undefined,
        callbackRequest(),
        response as unknown as Response,
      ),
    ).toEqual({ url: 'http://localhost:5173/services?error=oauth' });
  });

  it('rejects a callback with a missing PKCE verifier', async () => {
    const request = {
      cookies: {
        area_oauth_state: STATE,
      },
    } as unknown as Request;

    expect(
      await controller.callback(
        'mock',
        CODE,
        STATE,
        undefined,
        request,
        response as unknown as Response,
      ),
    ).toEqual({ url: 'http://localhost:5173/services?error=oauth' });
  });

  it('rejects an authorization error returned by the provider', async () => {
    expect(
      await controller.callback(
        'mock',
        undefined,
        STATE,
        'access_denied',
        callbackRequest('c'.repeat(43)),
        response as unknown as Response,
      ),
    ).toEqual({ url: 'http://localhost:5173/services?error=oauth' });
  });

  it('clears temporary cookies after a successful callback', async () => {
    await controller.callback(
      'mock',
      CODE,
      STATE,
      undefined,
      callbackRequest(),
      response as unknown as Response,
    );

    expect(response.clearCookie).toHaveBeenCalledWith('area_oauth_state', {
      path: '/oauth/mock/callback',
    });

    expect(response.clearCookie).toHaveBeenCalledWith('area_oauth_pkce', {
      path: '/oauth/mock/callback',
    });
  });

  it('clears temporary cookies after a rejected callback', async () => {
    const result = await controller.callback(
      'mock',
      CODE,
      STATE,
      undefined,
      callbackRequest('c'.repeat(43)),
      response as unknown as Response,
    );

    expect(result).toEqual({
      url: 'http://localhost:5173/services?error=oauth',
    });
    expect(response.clearCookie).toHaveBeenCalledTimes(2);
  });

  /**
   * Disconnects a service for the authenticated AREA user.
   */
  it('disconnects a service for the current user', async () => {
    oauthService.disconnectService.mockResolvedValue(undefined);

    const result = await controller.disconnect('mock', authenticatedRequest());

    expect(oauthService.disconnectService).toHaveBeenCalledWith(
      USER_ID,
      'mock',
    );

    expect(result).toEqual({
      message: 'OAuth service disconnected',
      service: 'mock',
    });
  });

  /**
   * Lists the OAuth services of the user identified by the AREA JWT.
   */
  it('lists the connections of the current user', async () => {
    const connections = [
      { service: 'github', connected: true, reconnectRequired: false },
    ];
    oauthService.listConnections.mockResolvedValue(connections);

    const result = await controller.listConnections(authenticatedRequest());

    expect(oauthService.listConnections).toHaveBeenCalledWith(USER_ID);
    expect(result).toEqual(connections);
  });

  /**
   * Refuses to list connections without an authenticated user.
   */
  it('rejects a connections request without an authenticated user', async () => {
    await expect(controller.listConnections({} as Request)).rejects.toThrow(
      UnauthorizedException,
    );

    expect(oauthService.listConnections).not.toHaveBeenCalled();
  });

  it('sets Calendar OAuth cookies on the shared Gmail callback path', async () => {
    oauthService.connect.mockResolvedValue({
      authorizationUrl: 'https://mock.example/authorize',
      state: STATE,
      codeVerifier: VERIFIER,
      callbackService: 'gmail',
    });

    await controller.connect(
      'google_calendar',
      authenticatedRequest() as never,
      response as unknown as Response,
    );

    expect(response.cookie).toHaveBeenCalledWith(
      'area_oauth_state',
      STATE,
      expect.objectContaining({
        httpOnly: true,
        path: '/oauth/gmail/callback',
      }),
    );

    expect(response.cookie).toHaveBeenCalledWith(
      'area_oauth_pkce',
      VERIFIER,
      expect.objectContaining({
        httpOnly: true,
        path: '/oauth/gmail/callback',
      }),
    );
  });
});
