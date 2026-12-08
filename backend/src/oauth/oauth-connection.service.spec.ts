import { OAuthConnectionService } from './oauth-connection.service';
import { OAuthTokenCipherService } from './security/oauth-token-cipher.service';
import { OAuthTokenService } from './oauth-token.service';
import { OAuthProviderRegistry } from './providers/oauth-provider.registry';
import { OAuthReconnectRequiredException } from './exceptions/oauth-reconnect-required.exception';

const USER_ID = 'user-123';
const SERVICE = 'mock';

/**
 * Tests delegated OAuth token persistence.
 * Database writes and encryption are mocked.
 */
describe('OAuthConnectionService', () => {
  let service: OAuthConnectionService;

  const repository = {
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
  };

  beforeEach(() => {
    jest.clearAllMocks();

    repository.findOne.mockResolvedValue(null);
    repository.create.mockImplementation((value) => value);
    repository.save.mockImplementation(async (value) => value);

    cipher.encrypt.mockImplementation(
      (value: string) => `encrypted:${value}`,
    );

    cipher.decrypt.mockImplementation(
      (value: string) => value.replace('encrypted:', ''),
    );

    providerRegistry.get.mockReturnValue({
      name: SERVICE,
      tokenUrl: 'https://mock.example/token',
      revocationUrl: 'https://mock.example/revoke',
      clientId: 'area-mock-client',
    });

    tokenService.revokeToken.mockResolvedValue(undefined);

    service = new OAuthConnectionService(
      repository as never,
      cipher as unknown as OAuthTokenCipherService,
      tokenService as unknown as OAuthTokenService,
      providerRegistry as unknown as OAuthProviderRegistry,
    );

    repository.update.mockResolvedValue({affected: 1,});
    repository.delete.mockResolvedValue({affected: 1,});
  });

  it('encrypts tokens before saving them', async () => {
    const tokens = {
      accessToken: 'access-token',
      refreshToken: 'refresh-token',
      expiresAt: new Date(),
    };

    await service.saveTokens(USER_ID, SERVICE, tokens);

    expect(cipher.encrypt).toHaveBeenCalledWith(
      'access-token',
    );

    expect(cipher.encrypt).toHaveBeenCalledWith(
      'refresh-token',
    );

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
    repository.findOne.mockResolvedValue({
      userId: USER_ID,
      serviceName: SERVICE,
      accessToken: 'encrypted:valid-access-token',
      refreshToken: 'encrypted:refresh-token',
      expiresAt: new Date(Date.now() + 3_600_000),
    });

    const accessToken = await service.getValidAccessToken(
      USER_ID,
      SERVICE,
    );

    expect(accessToken).toBe('valid-access-token');
    expect(tokenService.refreshAccessToken).not.toHaveBeenCalled();
  });

  /**
   * Refreshes an access token that is close to expiration.
   */
  it('refreshes an expiring access token', async () => {
    repository.findOne.mockResolvedValue({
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

    const accessToken = await service.getValidAccessToken(
      USER_ID,
      SERVICE,
    );

    expect(accessToken).toBe('new-access-token');

    expect(tokenService.refreshAccessToken).toHaveBeenCalledWith(
      expect.any(Object),
      'refresh-token',
    );

    expect(repository.save).toHaveBeenCalledWith(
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
    repository.findOne.mockResolvedValue({
      userId: USER_ID,
      serviceName: SERVICE,
      accessToken: 'encrypted:expired-access-token',
      refreshToken: null,
      expiresAt: new Date(Date.now() - 60_000),
    });

    await expect(
      service.getValidAccessToken(USER_ID, SERVICE),
    ).rejects.toThrow(
      'OAuth connection expired and cannot be refreshed',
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

    repository.findOne.mockResolvedValue(subscription);
    repository.remove.mockResolvedValue(subscription);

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

    expect(repository.delete).toHaveBeenCalledWith({userId: USER_ID, serviceName: SERVICE,});
  });

  /**
   * Ensures local credentials are deleted even if remote revocation fails.
   */
  it('deletes local tokens when remote revocation fails', async () => {
    repository.findOne.mockResolvedValue({
      userId: USER_ID,
      serviceName: SERVICE,
      accessToken: 'encrypted:access-token',
      refreshToken: 'encrypted:refresh-token',
    });

    tokenService.revokeToken.mockRejectedValue(
      new Error('Revocation failed'),
    );

    await expect(
      service.disconnect(USER_ID, SERVICE),
    ).resolves.toBeUndefined();

    expect(repository.delete).toHaveBeenCalledWith({
      userId: USER_ID,
      serviceName: SERVICE,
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

    repository.findOne.mockResolvedValue(subscription);

    tokenService.refreshAccessToken.mockRejectedValue(
      new OAuthReconnectRequiredException(),
    );

    await expect(
      service.getValidAccessToken(USER_ID, SERVICE),
    ).rejects.toThrow(OAuthReconnectRequiredException);

    expect(repository.update).toHaveBeenCalledWith(
      { id: 'subscription-id' },
      { reconnectRequired: true },
    );

    expect(repository.save).not.toHaveBeenCalled();
  });

  /**
   * Prevents repeated refresh attempts for an invalid connection.
   */
  it('rejects a connection already requiring reconnection', async () => {
    repository.findOne.mockResolvedValue({
      id: 'subscription-id',
      userId: USER_ID,
      serviceName: SERVICE,
      accessToken: 'encrypted:access-token',
      refreshToken: 'encrypted:refresh-token',
      reconnectRequired: true,
      expiresAt: new Date(Date.now() - 60_000),
    });

    await expect(
      service.getValidAccessToken(USER_ID, SERVICE),
    ).rejects.toThrow(OAuthReconnectRequiredException);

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
});
