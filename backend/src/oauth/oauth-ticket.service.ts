import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, MoreThan, Repository } from 'typeorm';
import { OAuthTicket } from './entities/oauth-ticket.entity';
import { generateState, hashState } from './utils/oauth-crypto';

const TICKET_LIFETIME_MS = 60 * 1000;

/**
 * Data recovered from a successfully consumed mobile OAuth start ticket.
 */
export interface ConsumedOAuthTicket {
  userId: string;
  serviceName: string;
}

/**
 * Manages short-lived, single-use tickets that bridge an authenticated mobile
 * API call and the system browser opening the OAuth flow.
 */
@Injectable()
export class OauthTicketService {
  constructor(
    @InjectRepository(OAuthTicket)
    private readonly ticketsRepository: Repository<OAuthTicket>,
    @InjectDataSource()
    private readonly dataSource: DataSource,
  ) {}

  /**
   * Creates a 60-second single-use ticket for an authenticated AREA user.
   * Only the SHA-256 hash of the ticket is persisted.
   */
  async create(userId: string, serviceName: string): Promise<string> {
    const ticket = generateState();

    const pendingTicket = this.ticketsRepository.create({
      userId,
      serviceName,
      ticketHash: hashState(ticket),
      expiresAt: new Date(Date.now() + TICKET_LIFETIME_MS),
    });

    await this.ticketsRepository.save(pendingTicket);
    return ticket;
  }

  /**
   * Validates and atomically consumes a pending mobile OAuth start ticket.
   */
  async consume(
    ticket: string,
    serviceName: string,
  ): Promise<ConsumedOAuthTicket> {
    if (!/^[A-Za-z0-9_-]{43}$/.test(ticket)) {
      throw new BadRequestException('Invalid or expired OAuth ticket');
    }

    return this.dataSource.transaction(async (manager) => {
      const repository = manager.getRepository(OAuthTicket);

      const pending = await repository.findOne({
        where: {
          ticketHash: hashState(ticket),
          serviceName,
          expiresAt: MoreThan(new Date()),
        },
        lock: { mode: 'pessimistic_write' },
      });

      if (!pending) {
        throw new BadRequestException('Invalid or expired OAuth ticket');
      }

      await repository.remove(pending);
      return {
        userId: pending.userId,
        serviceName: pending.serviceName,
      };
    });
  }

  /**
   * Removes expired start tickets from the database.
   */
  async deleteExpired(): Promise<void> {
    await this.ticketsRepository
      .createQueryBuilder()
      .delete()
      .from(OAuthTicket)
      .where('expires_at <= NOW()')
      .execute();
  }
}
