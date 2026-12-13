import { BadRequestException } from '@nestjs/common';

import { OauthTicketService } from './oauth-ticket.service';
import { hashState } from './utils/oauth-crypto';

const USER_ID = 'user-123';
const SERVICE = 'mock';
const TICKET = 't'.repeat(43);

/**
 * Tests the lifecycle of single-use mobile OAuth start tickets.
 */
describe('OauthTicketService', () => {
  let service: OauthTicketService;

  const ticketsRepository = {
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

    ticketsRepository.create.mockImplementation((value) => value);
    ticketsRepository.save.mockImplementation(async (value) => value);

    manager.getRepository.mockReturnValue(transactionRepository);

    dataSource.transaction.mockImplementation(
      async (callback: (manager: unknown) => Promise<unknown>) =>
        callback(manager),
    );

    service = new OauthTicketService(
      ticketsRepository as never,
      dataSource as never,
    );
  });

  it('creates a hashed single-use start ticket with a 60-second lifetime', async () => {
    const before = Date.now();
    const ticket = await service.create(USER_ID, SERVICE);
    const after = Date.now();

    expect(ticket).toMatch(/^[A-Za-z0-9_-]{43}$/);

    const saved = ticketsRepository.create.mock.calls[0][0];
    expect(saved.userId).toBe(USER_ID);
    expect(saved.serviceName).toBe(SERVICE);
    expect(saved.ticketHash).not.toBe(ticket);
    expect(saved.ticketHash).toBe(hashState(ticket));
    expect(saved.expiresAt.getTime()).toBeGreaterThanOrEqual(before + 60_000);
    expect(saved.expiresAt.getTime()).toBeLessThanOrEqual(after + 60_000);
    expect(ticketsRepository.save).toHaveBeenCalledTimes(1);
  });

  it('consumes a valid ticket with a pessimistic write lock', async () => {
    const pending = {
      id: 'ticket-id',
      userId: USER_ID,
      serviceName: SERVICE,
      ticketHash: hashState(TICKET),
      expiresAt: new Date(Date.now() + 30_000),
    };

    transactionRepository.findOne.mockResolvedValue(pending);
    transactionRepository.remove.mockResolvedValue(pending);

    const result = await service.consume(TICKET, SERVICE);

    expect(result).toEqual({
      userId: USER_ID,
      serviceName: SERVICE,
    });
    expect(transactionRepository.findOne).toHaveBeenCalledWith(
      expect.objectContaining({
        lock: { mode: 'pessimistic_write' },
      }),
    );
    expect(transactionRepository.remove).toHaveBeenCalledWith(pending);
  });

  it('rejects a malformed ticket without querying the database', async () => {
    await expect(service.consume('bad-ticket', SERVICE)).rejects.toThrow(
      BadRequestException,
    );

    expect(dataSource.transaction).not.toHaveBeenCalled();
  });

  it('rejects an unknown, expired or already consumed ticket', async () => {
    const pending = {
      userId: USER_ID,
      serviceName: SERVICE,
    };

    transactionRepository.findOne
      .mockResolvedValueOnce(pending)
      .mockResolvedValueOnce(null);

    await service.consume(TICKET, SERVICE);

    await expect(service.consume(TICKET, SERVICE)).rejects.toThrow(
      'Invalid or expired OAuth ticket',
    );
    expect(transactionRepository.remove).toHaveBeenCalledTimes(1);
  });
});
