import {
  ConflictException,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { IsNull } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { AuthService } from './auth.service';
import type { User } from '../users/entities/user.entity';

jest.mock('bcrypt', () => {
  const actual = jest.requireActual('bcrypt');
  return {
    ...actual,
    compare: jest.fn(actual.compare),
    hash: jest.fn(actual.hash),
  };
});

const PASSWORD = 'CorrectPassword123!';
const WRONG_PASSWORD = 'IntentionallyWrongPassword123!';
const KNOWN = 'known@area.dev';
const UNVERIFIED = 'unverified@area.dev';
const UNKNOWN = 'unknown@area.dev';

describe('AuthService.login', () => {
  let service: AuthService;
  let users: Map<string, User>;

  beforeAll(async () => {
    const passwordHash = await bcrypt.hash(PASSWORD, 12);
    users = new Map([
      [
        KNOWN,
        {
          id: '1',
          email: KNOWN,
          passwordHash,
          emailVerifiedAt: new Date(),
        } as User,
      ],
      [
        UNVERIFIED,
        {
          id: '2',
          email: UNVERIFIED,
          passwordHash,
          emailVerifiedAt: null,
        } as User,
      ],
    ]);
    const usersRepository = {
      findOne: async ({ where }: { where: { email: string } }) =>
        users.get(where.email) ?? null,
      create: (user: Partial<User>) => user,
      save: async (user: Partial<User>) => ({ id: '3', ...user }),
    };
    const emailVerification = { sendVerificationEmail: async () => undefined };
    const jwt = { signAsync: async () => 'token' };
    service = new AuthService(
      usersRepository as never,
      {} as never,
      emailVerification as never,
      jwt as never,
    );
  });

  beforeEach(() => jest.clearAllMocks());

  it('logs in a verified user with the right password', async () => {
    await expect(
      service.login({ email: KNOWN, password: PASSWORD }),
    ).resolves.toMatchObject({
      access_token: 'token',
    });
  });

  it.each([
    ['an unknown email', UNKNOWN, PASSWORD],
    ['a wrong password', KNOWN, WRONG_PASSWORD],
    ['an email not verified yet', UNVERIFIED, PASSWORD],
  ])('refuses %s with the same error', async (_, email, password) => {
    const attempt = service.login({ email, password });
    await expect(attempt).rejects.toThrow(UnauthorizedException);
    await expect(attempt).rejects.toThrow('Invalid Credentials');
  });

  it('still runs bcrypt for an unknown email, with the cost of a real password hash', async () => {
    await service.register({ email: 'new@area.dev', password: PASSWORD });
    const realHash = await (bcrypt.hash as jest.Mock).mock.results[0].value;

    await expect(
      service.login({ email: UNKNOWN, password: PASSWORD }),
    ).rejects.toThrow();
    expect(bcrypt.compare).toHaveBeenCalledTimes(1);
    const dummyHash = (bcrypt.compare as jest.Mock).mock.calls[0][1];
    expect(bcrypt.getRounds(dummyHash)).toBe(bcrypt.getRounds(realHash));
  });

  it('takes a comparable time for a known and an unknown email', async () => {
    const time = async (email: string) => {
      const start = performance.now();
      await service
        .login({ email, password: WRONG_PASSWORD })
        .catch(() => undefined);
      return performance.now() - start;
    };
    const median = (values: number[]) =>
      [...values].sort((a, b) => a - b)[values.length >> 1];

    await time(KNOWN);
    await time(UNKNOWN);
    const known: number[] = [];
    const unknown: number[] = [];
    for (let i = 0; i < 5; i++) {
      if (i % 2 === 0) {
        known.push(await time(KNOWN));
        unknown.push(await time(UNKNOWN));
      } else {
        unknown.push(await time(UNKNOWN));
        known.push(await time(KNOWN));
      }
    }
    const [a, b] = [median(known), median(unknown)];
    expect(Math.max(a, b) / Math.min(a, b)).toBeLessThan(3);
  }, 30_000);
});

describe('AuthService.register', () => {
  const sendVerificationEmail = jest.fn();
  const save = jest.fn();
  const remove = jest.fn();
  let service: AuthService;

  beforeEach(() => {
    jest.clearAllMocks();
    save.mockImplementation(async (user: Partial<User>) => ({
      id: 'new-id',
      ...user,
    }));
    const usersRepository = {
      create: (user: Partial<User>) => user,
      save,
      delete: remove,
    };
    service = new AuthService(
      usersRepository as never,
      {} as never,
      { sendVerificationEmail } as never,
      {} as never,
    );
  });

  it('stores a normalized email and a bcrypt hash, never the password', async () => {
    await service.register({ email: '  New@Area.DEV ', password: PASSWORD });

    const saved = save.mock.calls[0][0];
    expect(saved.email).toBe('new@area.dev');
    expect(saved.passwordHash).not.toBe(PASSWORD);
    await expect(bcrypt.compare(PASSWORD, saved.passwordHash)).resolves.toBe(
      true,
    );
    expect(saved.emailVerifiedAt).toBeNull();
  });

  it('sends the verification email and returns an unverified user', async () => {
    await expect(
      service.register({ email: 'new@area.dev', password: PASSWORD }),
    ).resolves.toEqual({
      id: 'new-id',
      email: 'new@area.dev',
      emailVerifiedAt: false,
    });
    expect(sendVerificationEmail).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'new-id' }),
    );
    expect(remove).not.toHaveBeenCalled();
  });

  it('removes the account when the email cannot be sent, so the user can try again', async () => {
    jest.spyOn(Logger.prototype, 'error').mockImplementationOnce(() => {});
    sendVerificationEmail.mockRejectedValueOnce(new Error('ETIMEDOUT'));

    await expect(
      service.register({ email: 'new@area.dev', password: PASSWORD }),
    ).rejects.toThrow(ServiceUnavailableException);
    expect(remove).toHaveBeenCalledWith({
      id: 'new-id',
      emailVerifiedAt: IsNull(),
    });
  });

  it('refuses an email already registered with a 409 and sends no email', async () => {
    save.mockRejectedValue({ driverError: { code: '23505' } });

    await expect(
      service.register({ email: 'new@area.dev', password: PASSWORD }),
    ).rejects.toThrow(ConflictException);
    expect(sendVerificationEmail).not.toHaveBeenCalled();
  });

  it('lets other database errors through', async () => {
    const failure = new Error('connection lost');
    save.mockRejectedValue(failure);

    await expect(
      service.register({ email: 'new@area.dev', password: PASSWORD }),
    ).rejects.toBe(failure);
  });
});
