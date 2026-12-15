import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { QueryFailedError } from 'typeorm';
import { AuthService } from './auth.service';
import { User } from '../users/entities/user.entity';
import { ExternalIdentity } from '../users/entities/external-identity.entity';

const IDENTITY = { providerUserId: 'google-subject', email: 'google@area.dev' };
const VERIFIED_USER = {
  id: 'area-user-id',
  email: 'local@area.dev',
  emailVerifiedAt: new Date(),
};

function createTestService() {
  const transactionUsers = {
    findOne: jest.fn().mockResolvedValue(null),
    create: jest.fn((user: Partial<User>) => user),
    save: jest.fn(async (user: Partial<User>) => ({
      id: 'new-area-user',
      ...user,
    })),
  };
  const transactionIdentities = {
    findOne: jest.fn().mockResolvedValue(null),
    create: jest.fn((identity: Partial<ExternalIdentity>) => identity),
    save: jest.fn().mockResolvedValue(undefined),
  };
  const manager = {
    getRepository: jest.fn((entity: unknown) => {
      if (entity === User) return transactionUsers;
      if (entity === ExternalIdentity) return transactionIdentities;
      throw new Error('Unexpected repository');
    }),
  };
  const transaction = jest.fn(
    async (callback: (value: typeof manager) => Promise<User>) =>
      callback(manager),
  );
  const users = {
    manager: { transaction },
    findOne: jest.fn().mockResolvedValue(VERIFIED_USER),
  };
  const insert = {
    insert: jest.fn().mockReturnThis(),
    into: jest.fn().mockReturnThis(),
    values: jest.fn().mockReturnThis(),
    orIgnore: jest.fn().mockReturnThis(),
    execute: jest.fn().mockResolvedValue({}),
  };
  const identities = {
    findOne: jest.fn().mockResolvedValue({ userId: VERIFIED_USER.id }),
    createQueryBuilder: jest.fn(() => insert),
  };
  const jwt = { signAsync: jest.fn().mockResolvedValue('area-token') };
  const emailVerification = { sendVerificationEmail: jest.fn() };
  const service = new AuthService(
    users as never,
    identities as never,
    emailVerification as never,
    jwt as never,
  );

  return {
    service,
    users,
    identities,
    transactionUsers,
    transactionIdentities,
    manager,
    transaction,
    insert,
    jwt,
    emailVerification,
  };
}

function databaseError(code: string): QueryFailedError {
  return new QueryFailedError(
    'INSERT',
    [],
    Object.assign(new Error('database failure'), { code }),
  );
}

describe('AuthService.loginGoogle', () => {
  let context: ReturnType<typeof createTestService>;

  beforeEach(() => {
    context = createTestService();
  });

  it('uses the linked AREA identifier even when the Google email has changed', async () => {
    context.transactionIdentities.findOne.mockResolvedValue({
      user: VERIFIED_USER,
    });

    await expect(context.service.loginGoogle(IDENTITY)).resolves.toEqual({
      access_token: 'area-token',
      token_type: 'Bearer',
      expires_in: 3600,
    });
    expect(context.transactionIdentities.findOne).toHaveBeenCalledWith({
      where: { provider: 'google', providerUserId: IDENTITY.providerUserId },
      relations: { user: true },
    });
    expect(context.jwt.signAsync).toHaveBeenCalledWith({
      sub: VERIFIED_USER.id,
    });
    expect(context.transactionUsers.findOne).not.toHaveBeenCalled();
    expect(context.transactionUsers.save).not.toHaveBeenCalled();
    expect(context.transactionIdentities.save).not.toHaveBeenCalled();
  });

  it('creates a verified passwordless user and its Google identity in the transaction', async () => {
    await context.service.loginGoogle({
      ...IDENTITY,
      email: '  Google@AREA.dev ',
    });

    expect(context.transaction).toHaveBeenCalledTimes(1);
    expect(context.transactionUsers.findOne).toHaveBeenCalledWith({
      where: { email: 'google@area.dev' },
    });
    expect(context.transactionUsers.save).toHaveBeenCalledWith({
      email: 'google@area.dev',
      passwordHash: null,
      emailVerifiedAt: expect.any(Date),
    });
    expect(context.transactionIdentities.save).toHaveBeenCalledWith({
      userId: 'new-area-user',
      provider: 'google',
      providerUserId: IDENTITY.providerUserId,
    });
    expect(context.jwt.signAsync).toHaveBeenCalledWith({
      sub: 'new-area-user',
    });
    expect(context.users.findOne).not.toHaveBeenCalled();
    expect(context.identities.findOne).not.toHaveBeenCalled();
    expect(
      context.emailVerification.sendVerificationEmail,
    ).not.toHaveBeenCalled();
  });

  it('waits for the transaction to finish before issuing a JWT', async () => {
    context.transaction.mockImplementationOnce(async (callback) => {
      const user = await callback(context.manager);
      expect(context.jwt.signAsync).not.toHaveBeenCalled();
      return user;
    });

    await context.service.loginGoogle(IDENTITY);
    expect(context.jwt.signAsync).toHaveBeenCalledTimes(1);
  });

  it.each([new Date(), null])(
    'requires explicit linking for an existing email, verified at %s',
    async (emailVerifiedAt) => {
      context.transactionUsers.findOne.mockResolvedValue({
        ...VERIFIED_USER,
        emailVerifiedAt,
      });

      await expect(context.service.loginGoogle(IDENTITY)).rejects.toThrow(
        ConflictException,
      );
      expect(context.transactionUsers.save).not.toHaveBeenCalled();
      expect(context.transactionIdentities.save).not.toHaveBeenCalled();
      expect(context.jwt.signAsync).not.toHaveBeenCalled();
    },
  );

  it('refuses a linked AREA account whose email is not verified', async () => {
    context.transactionIdentities.findOne.mockResolvedValue({
      user: { ...VERIFIED_USER, emailVerifiedAt: null },
    });

    await expect(context.service.loginGoogle(IDENTITY)).rejects.toThrow(
      UnauthorizedException,
    );
    expect(context.jwt.signAsync).not.toHaveBeenCalled();
  });

  it('does not issue a JWT when saving the identity fails', async () => {
    const failure = new Error('identity write failed');
    context.transactionIdentities.save.mockRejectedValue(failure);

    await expect(context.service.loginGoogle(IDENTITY)).rejects.toBe(failure);
    expect(context.jwt.signAsync).not.toHaveBeenCalled();
  });

  it('does not create an identity when saving the user fails', async () => {
    const failure = new Error('user write failed');
    context.transactionUsers.save.mockRejectedValue(failure);

    await expect(context.service.loginGoogle(IDENTITY)).rejects.toBe(failure);
    expect(context.transactionIdentities.save).not.toHaveBeenCalled();
    expect(context.jwt.signAsync).not.toHaveBeenCalled();
  });

  it('recovers the same Google identity after a concurrent unique constraint failure', async () => {
    context.transaction.mockRejectedValue(databaseError('23505'));
    context.identities.findOne.mockResolvedValue({ user: VERIFIED_USER });

    await expect(context.service.loginGoogle(IDENTITY)).resolves.toHaveProperty(
      'access_token',
      'area-token',
    );
    expect(context.identities.findOne).toHaveBeenCalledWith({
      where: { provider: 'google', providerUserId: IDENTITY.providerUserId },
      relations: { user: true },
    });
    expect(context.jwt.signAsync).toHaveBeenCalledWith({
      sub: VERIFIED_USER.id,
    });
  });

  it('does not fall back to email matching after a concurrent conflict', async () => {
    context.transaction.mockRejectedValue(databaseError('23505'));
    context.identities.findOne.mockResolvedValue(null);

    await expect(context.service.loginGoogle(IDENTITY)).rejects.toThrow(
      ConflictException,
    );
    expect(context.users.findOne).not.toHaveBeenCalled();
    expect(context.jwt.signAsync).not.toHaveBeenCalled();
  });

  it('still refuses an unverified user found after a concurrent conflict', async () => {
    context.transaction.mockRejectedValue(databaseError('23505'));
    context.identities.findOne.mockResolvedValue({
      user: { ...VERIFIED_USER, emailVerifiedAt: null },
    });

    await expect(context.service.loginGoogle(IDENTITY)).rejects.toThrow(
      UnauthorizedException,
    );
    expect(context.jwt.signAsync).not.toHaveBeenCalled();
  });

  it('does not swallow other PostgreSQL errors', async () => {
    const failure = databaseError('40001');
    context.transaction.mockRejectedValue(failure);

    await expect(context.service.loginGoogle(IDENTITY)).rejects.toBe(failure);
    expect(context.identities.findOne).not.toHaveBeenCalled();
    expect(context.jwt.signAsync).not.toHaveBeenCalled();
  });
});

describe('AuthService.linkGoogle', () => {
  let context: ReturnType<typeof createTestService>;

  beforeEach(() => {
    context = createTestService();
  });

  it('links the authenticated AREA account using the verified Google identifier', async () => {
    await expect(
      context.service.linkGoogle(VERIFIED_USER.id, IDENTITY),
    ).resolves.toBeUndefined();

    expect(context.users.findOne).toHaveBeenCalledWith({
      where: { id: VERIFIED_USER.id },
    });
    expect(context.insert.values).toHaveBeenCalledWith({
      userId: VERIFIED_USER.id,
      provider: 'google',
      providerUserId: IDENTITY.providerUserId,
    });
    expect(context.insert.orIgnore).toHaveBeenCalledTimes(1);
    expect(context.identities.findOne).toHaveBeenCalledWith({
      where: { provider: 'google', providerUserId: IDENTITY.providerUserId },
    });
    expect(context.jwt.signAsync).not.toHaveBeenCalled();
  });

  it('accepts a repeated association with the same user', async () => {
    await context.service.linkGoogle(VERIFIED_USER.id, IDENTITY);
    await expect(
      context.service.linkGoogle(VERIFIED_USER.id, IDENTITY),
    ).resolves.toBeUndefined();
    expect(context.insert.orIgnore).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['a missing account', null],
    ['an unverified account', { ...VERIFIED_USER, emailVerifiedAt: null }],
  ])('refuses %s before attempting to link Google', async (_, user) => {
    context.users.findOne.mockResolvedValue(user);

    await expect(
      context.service.linkGoogle(VERIFIED_USER.id, IDENTITY),
    ).rejects.toThrow(UnauthorizedException);
    expect(context.insert.execute).not.toHaveBeenCalled();
  });

  it('refuses a Google identity owned by another AREA account', async () => {
    context.identities.findOne.mockResolvedValue({
      userId: 'another-area-user',
    });

    await expect(
      context.service.linkGoogle(VERIFIED_USER.id, IDENTITY),
    ).rejects.toThrow(ConflictException);
    expect(context.insert.orIgnore).toHaveBeenCalledTimes(1);
  });

  it('does not report success when the identity cannot be found after insertion', async () => {
    context.identities.findOne.mockResolvedValue(null);

    await expect(
      context.service.linkGoogle(VERIFIED_USER.id, IDENTITY),
    ).rejects.toThrow(ConflictException);
  });

  it('propagates insertion failures without reporting a successful link', async () => {
    const failure = new Error('database unavailable');
    context.insert.execute.mockRejectedValue(failure);

    await expect(
      context.service.linkGoogle(VERIFIED_USER.id, IDENTITY),
    ).rejects.toBe(failure);
    expect(context.identities.findOne).not.toHaveBeenCalled();
  });
});
