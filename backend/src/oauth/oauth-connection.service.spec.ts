import { OAuthConnectionService } from './oauth-connection.service';
import { OAuthTokenCipherService } from './security/oauth-token-cipher.service';
import { OAuthTokenService } from './oauth-token.service';
import { OAuthProviderRegistry } from './providers/oauth-provider.registry';
import { OAuthReconnectRequiredException } from './exceptions/oauth-reconnect-required.exception';
import { DataSource } from 'typeorm';

const USER_ID = 'user-123';
const SERVICE = 'mock';

/**
 * Tests delegated OAuth token persistence.
 * Database writes and encryption are mocked.
 */
describe('OAuthConnectionService', () => {
  let service: OAuthConnectionService;

  const repository = {
    find: jest.fn(),
    findOne: jest.fn(),
    create: jest.fn(),
    save: jest.fn(),
    remove: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
  };

  const cipher = {
    encrypt: jest.fn(),
    decrypt: jest.fn(),
  };

  const tokenService = {
    refreshAccessToken: jest.fn(),
    revokeToken: jest.fn(),
  };

  const providerRegistry = {
    get: jest.fn(),
    all: jest.fn(),
    allUnavailable: jest.fn(),
  };

  const manager = {
    findOne: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
  };

  const dataSource = {
    transaction: jest.fn(),
  };

  beforeEach(() => {
    jest.clearAllMocks();

    repository.find.mockResolvedValue([]);
    repository.findOne.mockResolvedValue(null);
    providerRegistry.all.mockReturnValue(['discord', 'github']);
    providerRegistry.allUnavailable.mockReturnValue([]);
    repository.create.mockImplementation((value) => value);
    repository.save.mockImplementation(async (value) => value);

    cipher.encrypt.mockImplementation((value: string) => `encrypted:${value}`);

    cipher.decrypt.mockImplementation((value: string) =>
      value.replace('encrypted:', ''),
    );

    providerRegistry.get.mockReturnValue({
      name: SERVICE,
      tokenUrl: 'https://mock.example/token',
      revocationUrl: 'https://mock.example/revoke',
      clientId: 'area-mock-client',
    });

    tokenService.revokeToken.mockResolvedValue(undefined);

    dataSource.transaction.mockImplementation(
      async (callback: (manager: unknown) => Promise<unknown>) =>
        callback(manager),
    );

    manager.findOne.mockResolvedValue(null);
    manager.update.mockResolvedValue({ affected: 1 });
    manager.delete.mockResolvedValue({ affected: 1 });

    service = new OAuthConnectionService(
      repository as never,
      cipher as unknown as OAuthTokenCipherService,
      tokenService as unknown as OAuthTokenService,
      providerRegistry as unknown as OAuthProviderRegistry,
      dataSource as unknown as DataSource,
    );

    repository.update.mockResolvedValue({ affected: 1 });
    repository.delete.mockResolvedValue({ affected: 1 });
  });

  it('encrypts tokens before saving them', async () => {
    const tokens = {
      accessToken: 'access-token',
      refreshToken: 'refresh-token',
      expiresAt: new Date(),
    };

    await service.saveTokens(USER_ID, SERVICE, tokens);

    expect(cipher.encrypt).toHaveBeenCalledWith('access-token');

    expect(cipher.encrypt).toHaveBeenCalledWith('refresh-token');

    expect(repository.save).toHaveBeenCalledWith(
      expect.objectContaining({
        accessToken: 'encrypted:access-token',
        refreshToken: 'encrypted:refresh-token',
      }),
    );
  });

  it('updates an existing service connection', async () => {
    repository.findOne.mockResolvedValue({
      id: 'subscription-id',
      userId: USER_ID,
      serviceName: SERVICE,
      accessToken: 'old-encrypted-access-token',
      refreshToken: 'old-encrypted-refresh-token',
      expiresAt: null,
    });

    const tokens = {
      accessToken: 'new-access-token',
      refreshToken: 'new-refresh-token',
      expiresAt: new Date(),
    };

    await service.saveTokens(USER_ID, SERVICE, tokens);

    expect(repository.create).not.toHaveBeenCalled();

    expect(repository.save).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'subscription-id',
        accessToken: 'encrypted:new-access-token',
        refreshToken: 'encrypted:new-refresh-token',
      }),
    );
  });

  it('preserves the refresh token when no replacement is issued', async () => {
    repository.findOne.mockResolvedValue({
      id: 'subscription-id',
      userId: USER_ID,
      serviceName: SERVICE,
      accessToken: 'old-access-token',
      refreshToken: 'encrypted:original-refresh-token',
      expiresAt: null,
    });

    await service.saveTokens(USER_ID, SERVICE, {
      accessToken: 'new-access-token',
      refreshToken: null,
      expiresAt: new Date(),
    });

    expect(repository.save).toHaveBeenCalledWith(
      expect.objectContaining({
        accessToken: 'encrypted:new-access-token',
        refreshToken: 'encrypted:original-refresh-token',
      }),
    );
  });

  it('does not encrypt a missing refresh token', async () => {
    await service.saveTokens(USER_ID, SERVICE, {
      accessToken: 'access-token',
      refreshToken: null,
      expiresAt: null,
    });

    expect(cipher.encrypt).toHaveBeenCalledTimes(1);

    expect(repository.save).toHaveBeenCalledWith(
      expect.objectContaining({
        refreshToken: null,
      }),
    );
  });

  /**
   * Returns an existing access token without refreshing it.
   */
  it('returns a valid access token without refreshing', async () => {
    manager.findOne.mockResolvedValue({
      id: 'subscription-id',
      userId: USER_ID,
      serviceName: SERVICE,
      accessToken: 'encrypted:valid-access-token',
      refreshToken: 'encrypted:refresh-token',
      expiresAt: new Date(Date.now() + 3_600_000),
    });

    const accessToken = await service.getValidAccessToken(USER_ID, SERVICE);

    expect(accessToken).toBe('valid-access-token');
    expect(tokenService.refreshAccessToken).not.toHaveBeenCalled();
  });

  /**
   * Refreshes an access token that is close to expiration.
   */
  it('refreshes an expiring access token', async () => {
    manager.findOne.mockResolvedValue({
      id: 'subscription-id',
      userId: USER_ID,
      serviceName: SERVICE,
      accessToken: 'encrypted:expired-access-token',
      refreshToken: 'encrypted:refresh-token',
      expiresAt: new Date(Date.now() + 30_000),
    });

    tokenService.refreshAccessToken.mockResolvedValue({
      accessToken: 'new-access-token',
      refreshToken: 'new-refresh-token',
      expiresAt: new Date(Date.now() + 3_600_000),
    });

    const accessToken = await service.getValidAccessToken(USER_ID, SERVICE);

    expect(accessToken).toBe('new-access-token');

    expect(tokenService.refreshAccessToken).toHaveBeenCalledWith(
      expect.any(Object),
      'refresh-token',
    );

    expect(manager.update).toHaveBeenCalledWith(
      expect.anything(),
      { id: 'subscription-id' },
      expect.objectContaining({
        accessToken: 'encrypted:new-access-token',
        refreshToken: 'encrypted:new-refresh-token',
      }),
    );
  });

  /**
   * Rejects a refresh when the connection has no refresh token.
   */
  it('rejects an expired connection without a refresh token', async () => {
    manager.findOne.mockResolvedValue({
      id: 'subscription-id',
      userId: USER_ID,
      serviceName: SERVICE,
      accessToken: 'encrypted:expired-access-token',
      refreshToken: null,
      expiresAt: new Date(Date.now() - 60_000),
    });

    await expect(service.getValidAccessToken(USER_ID, SERVICE)).rejects.toThrow(
      OAuthReconnectRequiredException,
    );

    expect(manager.update).toHaveBeenCalledWith(
      expect.anything(),
      { id: 'subscription-id' },
      { reconnectRequired: true },
    );
  });

  /**
   * Revokes tokens and deletes the local connection.
   */
  it('revokes and deletes a service connection', async () => {
    const subscription = {
      id: 'subscription-id',
      userId: USER_ID,
      serviceName: SERVICE,
      accessToken: 'encrypted:access-token',
      refreshToken: 'encrypted:refresh-token',
    };

    manager.findOne.mockResolvedValue(subscription);

    await service.disconnect(USER_ID, SERVICE);

    expect(tokenService.revokeToken).toHaveBeenCalledWith(
      expect.any(Object),
      'refresh-token',
      'refresh_token',
    );

    expect(tokenService.revokeToken).toHaveBeenCalledWith(
      expect.any(Object),
      'access-token',
      'access_token',
    );

    expect(manager.delete).toHaveBeenCalledWith(expect.anything(), {
      id: 'subscription-id',
    });
  });

  /**
   * Ensures local credentials are deleted even if remote revocation fails.
   */
  it('deletes local tokens when remote revocation fails', async () => {
    manager.findOne.mockResolvedValue({
      id: 'subscription-id',
      userId: USER_ID,
      serviceName: SERVICE,
      accessToken: 'encrypted:access-token',
      refreshToken: 'encrypted:refresh-token',
    });

    tokenService.revokeToken.mockRejectedValue(new Error('Revocation failed'));

    await expect(service.disconnect(USER_ID, SERVICE)).resolves.toBeUndefined();

    expect(manager.delete).toHaveBeenCalledWith(expect.anything(), {
      id: 'subscription-id',
    });
  });

  /**
   * Marks a subscription as requiring reconnection when refresh is revoked.
   */
  it('marks the connection for reconnection after invalid_grant', async () => {
    const subscription = {
      id: 'subscription-id',
      userId: USER_ID,
      serviceName: SERVICE,
      accessToken: 'encrypted:expired-access-token',
      refreshToken: 'encrypted:revoked-refresh-token',
      reconnectRequired: false,
      expiresAt: new Date(Date.now() - 60_000),
    };

    manager.findOne.mockResolvedValue(subscription);

    tokenService.refreshAccessToken.mockRejectedValue(
      new OAuthReconnectRequiredException(),
    );

    await expect(service.getValidAccessToken(USER_ID, SERVICE)).rejects.toThrow(
      OAuthReconnectRequiredException,
    );

    expect(manager.update).toHaveBeenCalledWith(
      expect.anything(),
      { id: 'subscription-id' },
      { reconnectRequired: true },
    );

    expect(repository.save).not.toHaveBeenCalled();
  });

  /**
   * Prevents repeated refresh attempts for an invalid connection.
   */
  it('rejects a connection already requiring reconnection', async () => {
    manager.findOne.mockResolvedValue({
      id: 'subscription-id',
      userId: USER_ID,
      serviceName: SERVICE,
      accessToken: 'encrypted:access-token',
      refreshToken: 'encrypted:refresh-token',
      reconnectRequired: true,
      expiresAt: new Date(Date.now() - 60_000),
    });

    await expect(service.getValidAccessToken(USER_ID, SERVICE)).rejects.toThrow(
      OAuthReconnectRequiredException,
    );

    expect(tokenService.refreshAccessToken).not.toHaveBeenCalled();
  });

  /**
   * Clears the reconnection flag after successful authorization.
   */
  it('clears reconnectRequired when saving new tokens', async () => {
    repository.findOne.mockResolvedValue({
      id: 'subscription-id',
      userId: USER_ID,
      serviceName: SERVICE,
      accessToken: 'encrypted:old-access-token',
      refreshToken: 'encrypted:old-refresh-token',
      reconnectRequired: true,
      expiresAt: new Date(Date.now() - 60_000),
    });

    await service.saveTokens(USER_ID, SERVICE, {
      accessToken: 'new-access-token',
      refreshToken: 'new-refresh-token',
      expiresAt: new Date(Date.now() + 3_600_000),
    });

    expect(repository.save).toHaveBeenCalledWith(
      expect.objectContaining({
        accessToken: 'encrypted:new-access-token',
        reconnectRequired: false,
      }),
    );
  });

  /**
   * Creates a new subscription using a single database save.
   */
  it('creates a subscription when none exists', async () => {
    repository.findOne.mockResolvedValue(null);

    await service.saveTokens(USER_ID, SERVICE, {
      accessToken: 'access-token',
      refreshToken: 'refresh-token',
      expiresAt: new Date(Date.now() + 3_600_000),
    });

    expect(repository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: USER_ID,
        serviceName: SERVICE,
        accessToken: 'encrypted:access-token',
        refreshToken: 'encrypted:refresh-token',
        reconnectRequired: false,
      }),
    );

    expect(repository.save).toHaveBeenCalledTimes(1);
  });

  /**
   * Ensures refreshing tokens never creates a new subscription.
   */
  it('updates the existing subscription during refresh', async () => {
    manager.findOne.mockResolvedValue({
      id: 'subscription-id',
      userId: USER_ID,
      serviceName: SERVICE,
      accessToken: 'encrypted:old-access-token',
      refreshToken: 'encrypted:old-refresh-token',
      reconnectRequired: false,
      expiresAt: new Date(Date.now() - 60_000),
    });

    tokenService.refreshAccessToken.mockResolvedValue({
      accessToken: 'new-access-token',
      refreshToken: 'new-refresh-token',
      expiresAt: new Date(Date.now() + 3_600_000),
    });

    await service.getValidAccessToken(USER_ID, SERVICE);

    expect(manager.update).toHaveBeenCalledWith(
      expect.anything(),
      { id: 'subscription-id' },
      expect.objectContaining({
        accessToken: 'encrypted:new-access-token',
        refreshToken: 'encrypted:new-refresh-token',
      }),
    );

    expect(repository.create).not.toHaveBeenCalled();
    expect(repository.save).not.toHaveBeenCalled();
  });

  /**
   * Reuses a token that was refreshed by another runner.
   */
  it('does not refresh an already updated subscription', async () => {
    manager.findOne.mockResolvedValue({
      id: 'subscription-id',
      userId: USER_ID,
      serviceName: SERVICE,
      accessToken: 'encrypted:valid-access-token',
      refreshToken: 'encrypted:new-refresh-token',
      reconnectRequired: false,
      expiresAt: new Date(Date.now() + 3_600_000),
    });

    const token = await service.getValidAccessToken(USER_ID, SERVICE);

    expect(token).toBe('valid-access-token');

    expect(tokenService.refreshAccessToken).not.toHaveBeenCalled();
    expect(manager.update).not.toHaveBeenCalled();
  });

  /**
   * Deletes local credentials when the provider is no longer registered.
   */
  it('disconnects even when the provider is missing', async () => {
    manager.findOne.mockResolvedValue({
      id: 'subscription-id',
      userId: USER_ID,
      serviceName: SERVICE,
      accessToken: 'encrypted:access-token',
      refreshToken: 'encrypted:refresh-token',
    });

    providerRegistry.get.mockImplementation(() => {
      throw new Error('Provider not found');
    });

    await expect(service.disconnect(USER_ID, SERVICE)).resolves.toBeUndefined();

    expect(manager.delete).toHaveBeenCalledWith(expect.anything(), {
      id: 'subscription-id',
    });

    expect(tokenService.revokeToken).not.toHaveBeenCalled();
  });

  /**
   * Prevents refresh from recreating a deleted connection.
   */
  it('does not recreate a deleted subscription', async () => {
    manager.findOne.mockResolvedValue(null);

    await expect(service.getValidAccessToken(USER_ID, SERVICE)).rejects.toThrow(
      'OAuth service not connected',
    );

    expect(manager.update).not.toHaveBeenCalled();
    expect(repository.save).not.toHaveBeenCalled();
  });

  /**
   * Lists every registered provider with the state of the user's connection.
   */
  it('lists every OAuth service with its connection state', async () => {
    repository.find.mockResolvedValue([
      { serviceName: 'github', reconnectRequired: false },
    ]);

    await expect(service.listConnections(USER_ID)).resolves.toEqual([
      {
        service: 'discord',
        connected: false,
        reconnectRequired: false,
        available: true,
      },
      {
        service: 'github',
        connected: true,
        reconnectRequired: false,
        available: true,
      },
    ]);
  });

  /**
   * Reads only the user's own rows, without their tokens.
   */
  it('reads only the connections of the user, without tokens', async () => {
    await service.listConnections(USER_ID);

    expect(repository.find).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: USER_ID },
        select: { serviceName: true, reconnectRequired: true, grantedScopes: true, },
      }),
    );
  });

  /**
   * Never returns tokens, even if the database row contains them.
   */
  it('never returns tokens', async () => {
    repository.find.mockResolvedValue([
      {
        serviceName: 'github',
        reconnectRequired: false,
        accessToken: 'encrypted:access-token',
        refreshToken: 'encrypted:refresh-token',
      },
    ]);

    const connections = await service.listConnections(USER_ID);

    expect(connections).toEqual([
      {
        service: 'discord',
        connected: false,
        reconnectRequired: false,
        available: true,
      },
      {
        service: 'github',
        connected: true,
        reconnectRequired: false,
        available: true,
      },
    ]);
    expect(JSON.stringify(connections)).not.toContain('token');
  });

  /**
   * Reports a connection whose authorization can no longer be refreshed.
   */
  it('reports a connection that must be reconnected', async () => {
    repository.find.mockResolvedValue([
      { serviceName: 'discord', reconnectRequired: true },
    ]);

    const connections = await service.listConnections(USER_ID);

    expect(connections[0]).toEqual({
      service: 'discord',
      connected: true,
      reconnectRequired: true,
      available: true,
    });
  });

  /**
   * Leaves out a stored connection whose provider is no longer registered.
   */
  it('ignores connections of providers that are not registered', async () => {
    providerRegistry.all.mockReturnValue(['github']);
    repository.find.mockResolvedValue([
      { serviceName: 'discord', reconnectRequired: false },
    ]);

    await expect(service.listConnections(USER_ID)).resolves.toEqual([
      {
        service: 'github',
        connected: false,
        reconnectRequired: false,
        available: true,
      },
    ]);
  });

  /**
   * Lists a service the server has no credentials for, so the clients
   * can tell it apart from a service that needs no connection.
   */
  it('lists the services that are not configured as unavailable', async () => {
    providerRegistry.all.mockReturnValue(['github']);
    providerRegistry.allUnavailable.mockReturnValue(['discord']);
    repository.find.mockResolvedValue([]);

    await expect(service.listConnections(USER_ID)).resolves.toEqual([
      {
        service: 'github',
        connected: false,
        reconnectRequired: false,
        available: true,
      },
      {
        service: 'discord',
        connected: false,
        reconnectRequired: false,
        available: false,
      },
    ]);
  });

  /**
   * Returns an empty list when the server offers no OAuth service.
   */
  it('returns an empty list when no provider is registered', async () => {
    providerRegistry.all.mockReturnValue([]);
    repository.find.mockResolvedValue([
      { serviceName: 'github', reconnectRequired: false },
    ]);

    await expect(service.listConnections(USER_ID)).resolves.toEqual([]);
  });

  /**
   * Records that a service refused the access token.
   */
  it('marks a service connection to be made again', async () => {
    await service.markReconnectRequired(USER_ID, SERVICE);

    expect(repository.update).toHaveBeenCalledWith(
      { userId: USER_ID, serviceName: SERVICE },
      { reconnectRequired: true },
    );
  });

  describe('Shared Google connection', () => {
    const scopes = [
      'https://www.googleapis.com/auth/gmail.modify',
      'https://www.googleapis.com/auth/calendar.events',
    ];

    beforeEach(() => {
      providerRegistry.all.mockReturnValue(['gmail', 'google_calendar']);

      providerRegistry.get.mockImplementation((name: string) => ({
        name,
        connectionName: name === 'google_calendar' ? 'gmail' : undefined,
        scopes,
        requireGrantedScopes: true,
      }));
    });

    it('requires reconnection for legacy Gmail subscriptions', async () => {
      repository.find.mockResolvedValue([
        {
          serviceName: 'gmail',
          reconnectRequired: false,
          grantedScopes: null,
        },
      ]);

      const connections = await service.listConnections(USER_ID);

      expect(connections).toEqual([
        {
          service: 'gmail',
          connected: true,
          reconnectRequired: true,
          available: true,
        },
        {
          service: 'google_calendar',
          connected: true,
          reconnectRequired: true,
          available: true,
        },
      ]);
    });

    it('shares an authorized connection between Gmail and Calendar', async () => {
      repository.find.mockResolvedValue([
        {
          serviceName: 'gmail',
          reconnectRequired: false,
          grantedScopes: scopes,
        },
      ]);

      const connections = await service.listConnections(USER_ID);

      expect(connections).toEqual([
        {
          service: 'gmail',
          connected: true,
          reconnectRequired: false,
          available: true,
        },
        {
          service: 'google_calendar',
          connected: true,
          reconnectRequired: false,
          available: true,
        },
      ]);
    });

    it('retrieves the Gmail access token for Calendar', async () => {
      manager.findOne.mockResolvedValue({
        id: 'subscription-id',
        userId: USER_ID,
        serviceName: 'gmail',
        accessToken: 'encrypted:google-access-token',
        reconnectRequired: false,
        grantedScopes: scopes,
        expiresAt: new Date(Date.now() + 3_600_000),
      });

      await expect(
        service.getValidAccessToken(USER_ID, 'google_calendar'),
      ).resolves.toBe('google-access-token');

      expect(manager.findOne).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          where: {
            userId: USER_ID,
            serviceName: 'gmail',
          },
        }),
      );
    });

    it('rejects Calendar access without the required scope', async () => {
      manager.findOne.mockResolvedValue({
        id: 'subscription-id',
        userId: USER_ID,
        serviceName: 'gmail',
        accessToken: 'encrypted:google-access-token',
        reconnectRequired: false,
        grantedScopes: [scopes[0]],
        expiresAt: new Date(Date.now() + 3_600_000),
      });

      await expect(
        service.getValidAccessToken(USER_ID, 'google_calendar'),
      ).rejects.toThrow(OAuthReconnectRequiredException);

      expect(cipher.decrypt).not.toHaveBeenCalled();
    });

    it('rejects an authorization with missing permissions', async () => {
      await expect(
        service.saveTokens(USER_ID, 'gmail', {
          accessToken: 'google-access-token',
          refreshToken: 'google-refresh-token',
          expiresAt: null,
          grantedScopes: [scopes[0]],
        }),
      ).rejects.toThrow(OAuthReconnectRequiredException);

      expect(repository.save).not.toHaveBeenCalled();
    });

    it('requires reconnection when refreshed tokens lose a required scope', async () => {
      manager.findOne.mockResolvedValue({
        id: 'subscription-id',
        userId: USER_ID,
        serviceName: 'gmail',
        accessToken: 'encrypted:access-token',
        refreshToken: 'encrypted:refresh-token',
        reconnectRequired: false,
        grantedScopes: scopes,
        expiresAt: new Date(Date.now() - 60_000),
      });

      tokenService.refreshAccessToken.mockResolvedValue({
        accessToken: 'new-access-token',
        refreshToken: null,
        expiresAt: new Date(Date.now() + 3_600_000),
        grantedScopes: [scopes[0]],
      });

      await expect(
        service.getValidAccessToken(USER_ID, 'google_calendar'),
      ).rejects.toThrow(OAuthReconnectRequiredException);

      expect(manager.update).toHaveBeenCalledWith(
        expect.anything(),
        {id: 'subscription-id'},
        expect.objectContaining({
          reconnectRequired: true,
          grantedScopes: [scopes[0]],
        }),
      );
    });

    it('disconnects the shared Gmail subscription from Calendar', async () => {
      manager.findOne.mockResolvedValue({
        id: 'subscription-id',
        serviceName: 'gmail',
        accessToken: 'encrypted:access-token',
        refreshToken: 'encrypted:refresh-token',
      });

      await service.disconnect(USER_ID, 'google_calendar');

      expect(manager.findOne).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          where: {
            userId: USER_ID,
            serviceName: 'gmail',
          },
        }),
      );

      expect(manager.delete).toHaveBeenCalledWith(
        expect.anything(),
        {id: 'subscription-id'},
      );
    });
  });
});
