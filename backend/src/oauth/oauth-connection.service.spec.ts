import { OAuthConnectionService } from './oauth-connection.service';
import { OAuthTokenCipherService } from './security/oauth-token-cipher.service';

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
  };

  const cipher = {
    encrypt: jest.fn(),
    decrypt: jest.fn(),
  };

  beforeEach(() => {
    jest.clearAllMocks();

    repository.findOne.mockResolvedValue(null);
    repository.create.mockImplementation((value) => value);
    repository.save.mockImplementation(async (value) => value);

    cipher.encrypt.mockImplementation(
      (value: string) => `encrypted:${value}`,
    );

    service = new OAuthConnectionService(
      repository as never,
      cipher as unknown as OAuthTokenCipherService,
    );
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

  it('creates a subscription when none exists', async () => {
    const tokens = {
      accessToken: 'access-token',
      refreshToken: 'refresh-token',
      expiresAt: null,
    };

    await service.saveTokens(USER_ID, SERVICE, tokens);

    expect(repository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: USER_ID,
        serviceName: SERVICE,
      }),
    );

    expect(repository.save).toHaveBeenCalledTimes(1);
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
});
