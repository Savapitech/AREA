import { OauthService } from './oauth.service';

import { OauthStateService } from './oauth-state.service';
import { OauthTicketService } from './oauth-ticket.service';
import { OAuthProviderRegistry } from './providers/oauth-provider.registry';
import { OAuthTokenService } from './oauth-token.service';
import { OAuthConnectionService } from './oauth-connection.service';

import type { OAuthProvider } from './interfaces/oauth-provider.inteface';

const USER_ID = 'user-123';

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
 * Tests the generic OAuth authorization flow.
 * Dependencies are mocked to avoid database and network access.
 */
describe('OAuthService', () => {
  let service: OauthService;

  const stateService = {
    create: jest.fn(),
    consume: jest.fn(),
  };

  const providerRegistry = {
    get: jest.fn(),
  };

  const tokenService = {
    exchangeCode: jest.fn(),
  };

  const connectionService = {
    saveTokens: jest.fn(),
    disconnect: jest.fn(),
    listConnections: jest.fn(),
  };

  const ticketService = {
    create: jest.fn(),
    consume: jest.fn(),
  };

  beforeEach(() => {
    jest.clearAllMocks();

    stateService.create.mockResolvedValue('test-state');
    ticketService.create.mockResolvedValue('test-ticket');
    providerRegistry.get.mockReturnValue(provider);

    service = new OauthService(
      stateService as unknown as OauthStateService,
      providerRegistry as unknown as OAuthProviderRegistry,
      tokenService as unknown as OAuthTokenService,
      connectionService as unknown as OAuthConnectionService,
      ticketService as unknown as OauthTicketService,
    );
  });

  it('generates a valid authorization URL', async () => {
    const result = await service.connect(USER_ID, 'mock');

    const url = new URL(result.authorizationUrl);

    expect(url.origin).toBe('https://mock.example');
    expect(url.pathname).toBe('/authorize');

    expect(url.searchParams.get('response_type')).toBe('code');
    expect(url.searchParams.get('client_id')).toBe(provider.clientId);

    expect(url.searchParams.get('redirect_uri')).toBe(provider.redirectUri);

    expect(url.searchParams.get('state')).toBe('test-state');
  });

  it('stores the authorization state for the correct user', async () => {
    await service.connect(USER_ID, 'mock');

    expect(stateService.create).toHaveBeenCalledWith(
      USER_ID,
      'mock',
      null,
      'web',
    );
  });

  it('creates a mobile start ticket after verifying the provider', async () => {
    const ticket = await service.createMobileStartTicket(USER_ID, 'mock');

    expect(providerRegistry.get).toHaveBeenCalledWith('mock');
    expect(ticketService.create).toHaveBeenCalledWith(USER_ID, 'mock');
    expect(ticket).toBe('test-ticket');
  });

  it('redeems a mobile start ticket and starts a mobile OAuth state', async () => {
    ticketService.consume.mockResolvedValue({
      userId: USER_ID,
      serviceName: 'mock',
    });

    const result = await service.startMobileConnection('test-ticket', 'mock');

    expect(ticketService.consume).toHaveBeenCalledWith('test-ticket', 'mock');
    expect(stateService.create).toHaveBeenCalledWith(
      USER_ID,
      'mock',
      null,
      'mobile',
    );
    expect(new URL(result.authorizationUrl).origin).toBe(
      'https://mock.example',
    );
  });

  it('generates PKCE parameters when supported', async () => {
    const result = await service.connect(USER_ID, 'mock');

    const url = new URL(result.authorizationUrl);

    expect(result.codeVerifier).toBeTruthy();

    expect(url.searchParams.get('code_challenge')).toBeTruthy();

    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
  });

  it('does not use PKCE when unsupported', async () => {
    providerRegistry.get.mockReturnValue({
      ...provider,
      supportsPkce: false,
    });

    const result = await service.connect(USER_ID, 'mock');

    const url = new URL(result.authorizationUrl);

    expect(result.codeVerifier).toBeNull();

    expect(url.searchParams.has('code_challenge')).toBe(false);
  });

  it('uses the requested provider from the registry', async () => {
    await service.connect(USER_ID, 'mock');

    expect(providerRegistry.get).toHaveBeenCalledWith('mock');
  });

  it('consumes an authorization state', async () => {
    const pending = {
      userId: USER_ID,
      serviceName: 'mock',
      encryptedCodeVerifier: null,
    };

    stateService.consume.mockResolvedValue(pending);

    await expect(service.consumeState('test-state', 'mock')).resolves.toEqual(
      pending,
    );
  });

  it('exchanges and stores OAuth tokens', async () => {
    const tokens = {
      accessToken: 'access-token',
      refreshToken: 'refresh-token',
      expiresAt: new Date(),
    };

    tokenService.exchangeCode.mockResolvedValue(tokens);
    connectionService.saveTokens.mockResolvedValue(undefined);

    await service.completeConnection(
      USER_ID,
      'mock',
      'authorization-code',
      'pkce-verifier',
    );

    expect(tokenService.exchangeCode).toHaveBeenCalledWith(
      provider,
      'authorization-code',
      'pkce-verifier',
    );

    expect(connectionService.saveTokens).toHaveBeenCalledWith(
      USER_ID,
      'mock',
      tokens,
    );
  });

  /**
   * Delegates service disconnection to the connection manager.
   */
  it('disconnects an OAuth service', async () => {
    connectionService.disconnect.mockResolvedValue(undefined);

    await service.disconnectService(USER_ID, 'mock');

    expect(connectionService.disconnect).toHaveBeenCalledWith(USER_ID, 'mock');
  });

  /**
   * Delegates the list of connections to the connection manager.
   */
  it('lists the connections of a user', async () => {
    const connections = [
      { service: 'mock', connected: true, reconnectRequired: false },
    ];
    connectionService.listConnections.mockResolvedValue(connections);

    await expect(service.listConnections(USER_ID)).resolves.toEqual(
      connections,
    );
    expect(connectionService.listConnections).toHaveBeenCalledWith(USER_ID);
  });

  it('preserves provider-specific authorization parameters', async () => {
    providerRegistry.get.mockReturnValue({
      ...provider,
      name: 'gmail',
      authorizationUrl:
        'https://accounts.google.com/o/oauth2/v2/auth?access_type=offline&prompt=consent',
    });

    const result = await service.connect(USER_ID, 'gmail');
    const url = new URL(result.authorizationUrl);

    expect(url.searchParams.get('access_type')).toBe('offline');
    expect(url.searchParams.get('prompt')).toBe('consent');
    expect(url.searchParams.get('state')).toBe('test-state');
    expect(url.searchParams.get('code_challenge')).toBeTruthy();
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
  });

  it('adds the extra parameters of the provider', async () => {
    providerRegistry.get.mockReturnValue({
      ...provider,
      authorizationParams: { owner: 'user' },
    });

    const result = await service.connect(USER_ID, 'mock');

    expect(new URL(result.authorizationUrl).searchParams.get('owner')).toBe(
      'user',
    );
  });

  it('never lets a provider override the state or the client', async () => {
    providerRegistry.get.mockReturnValue({
      ...provider,
      authorizationParams: { state: 'forged', client_id: 'forged' },
    });

    const result = await service.connect(USER_ID, 'mock');
    const url = new URL(result.authorizationUrl);

    expect(url.searchParams.get('state')).toBe('test-state');
    expect(url.searchParams.get('client_id')).toBe(provider.clientId);
  });

  it('uses the Gmail callback state for Calendar connections', async () => {
    providerRegistry.get.mockReturnValue({
      ...provider,
      name: 'google_calendar',
      connectionName: 'gmail',
      redirectUri: 'http://localhost:3000/oauth/gmail/callback',
    });

    const result = await service.connect(USER_ID, 'google_calendar');

    expect(result.callbackService).toBe('gmail');

    expect(stateService.create).toHaveBeenCalledWith(
      USER_ID,
      'gmail',
      null,
      'web',
    );

    expect(new URL(result.authorizationUrl).searchParams.get('redirect_uri'))
      .toBe('http://localhost:3000/oauth/gmail/callback');
  });
});
