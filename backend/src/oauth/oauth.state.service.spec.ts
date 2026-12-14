import { BadRequestException } from '@nestjs/common';

import { OauthStateService } from './oauth-state.service';
import { hashState } from './utils/oauth-crypto';

const USER_ID = 'user-123';
const SERVICE = 'mock';
const STATE = 'a'.repeat(43);

/**
 * Tests the lifecycle of pending OAuth authorization states.
 * Repository operations and transactions are simulated in memory.
 */
describe('OauthStateService', () => {
  let service: OauthStateService;

  const statesRepository = {
    create: jest.fn(),
    save: jest.fn(),
    createQueryBuilder: jest.fn(),
  };

  const transactionRepository = {
    findOne: jest.fn(),
    remove: jest.fn(),
  };

  const manager = {
    getRepository: jest.fn(),
  };

  const dataSource = {
    transaction: jest.fn(),
  };

  beforeEach(() => {
    jest.clearAllMocks();

    statesRepository.create.mockImplementation((value) => value);
    statesRepository.save.mockImplementation(async (value) => value);

    manager.getRepository.mockReturnValue(transactionRepository);

    dataSource.transaction.mockImplementation(
      async (callback: (manager: unknown) => Promise<unknown>) =>
        callback(manager),
    );

    service = new OauthStateService(
      statesRepository as never,
      dataSource as never,
    );
  });

  it('creates a temporary OAuth state', async () => {
    const state = await service.create(USER_ID, SERVICE, null);

    expect(state).toMatch(/^[A-Za-z0-9_-]{43}$/);

    expect(statesRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: USER_ID,
        serviceName: SERVICE,
        stateHash: hashState(state),
        codeVerifier: null,
        client: 'web',
        expiresAt: expect.any(Date),
      }),
    );

    expect(statesRepository.save).toHaveBeenCalledTimes(1);
  });

  it('does not store the raw state', async () => {
    const state = await service.create(USER_ID, SERVICE, null);

    const saved = statesRepository.create.mock.calls[0][0];

    expect(saved.stateHash).not.toBe(state);
    expect(saved.stateHash).toBe(hashState(state));
  });

  it('creates states with a ten-minute lifetime', async () => {
    const before = Date.now();

    await service.create(USER_ID, SERVICE, null);

    const after = Date.now();
    const saved = statesRepository.create.mock.calls[0][0];

    const expiration = saved.expiresAt.getTime();

    expect(expiration).toBeGreaterThanOrEqual(before + 10 * 60 * 1000);

    expect(expiration).toBeLessThanOrEqual(after + 10 * 60 * 1000);
  });

  it('consumes a valid state', async () => {
    const pending = {
      id: 'state-id',
      userId: USER_ID,
      serviceName: SERVICE,
      stateHash: hashState(STATE),
      codeVerifier: null,
      expiresAt: new Date(Date.now() + 60_000),
    };

    transactionRepository.findOne.mockResolvedValue(pending);
    transactionRepository.remove.mockResolvedValue(pending);

    const result = await service.consume(STATE, SERVICE);

    expect(result).toEqual({
      userId: USER_ID,
      serviceName: SERVICE,
      encryptedCodeVerifier: null,
      client: 'web',
    });

    expect(transactionRepository.remove).toHaveBeenCalledWith(pending);
  });

  it('persists and returns the mobile client surface when specified', async () => {
    await service.create(USER_ID, SERVICE, null, 'mobile');

    expect(statesRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        client: 'mobile',
      }),
    );

    transactionRepository.findOne.mockResolvedValue({
      id: 'state-mobile',
      userId: USER_ID,
      serviceName: SERVICE,
      stateHash: hashState(STATE),
      codeVerifier: null,
      client: 'mobile',
      expiresAt: new Date(Date.now() + 60_000),
    });

    await expect(service.consume(STATE, SERVICE)).resolves.toEqual({
      userId: USER_ID,
      serviceName: SERVICE,
      encryptedCodeVerifier: null,
      client: 'mobile',
    });
  });

  it('uses a pessimistic lock when consuming a state', async () => {
    transactionRepository.findOne.mockResolvedValue({
      userId: USER_ID,
      serviceName: SERVICE,
      codeVerifier: null,
    });

    await service.consume(STATE, SERVICE);

    expect(transactionRepository.findOne).toHaveBeenCalledWith(
      expect.objectContaining({
        lock: {
          mode: 'pessimistic_write',
        },
      }),
    );
  });

  it('rejects a state with an invalid format', async () => {
    await expect(service.consume('invalid-state', SERVICE)).rejects.toThrow(
      BadRequestException,
    );

    expect(dataSource.transaction).not.toHaveBeenCalled();
  });

  it('rejects an unknown or expired state', async () => {
    transactionRepository.findOne.mockResolvedValue(null);

    await expect(service.consume(STATE, SERVICE)).rejects.toThrow(
      'Invalid or expired OAuth state',
    );
  });

  it('rejects a state that was already consumed', async () => {
    const pending = {
      userId: USER_ID,
      serviceName: SERVICE,
      codeVerifier: null,
    };

    transactionRepository.findOne
      .mockResolvedValueOnce(pending)
      .mockResolvedValueOnce(null);

    await service.consume(STATE, SERVICE);

    await expect(service.consume(STATE, SERVICE)).rejects.toThrow(
      BadRequestException,
    );

    expect(transactionRepository.remove).toHaveBeenCalledTimes(1);
  });
});
