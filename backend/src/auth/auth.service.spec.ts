import { UnauthorizedException } from '@nestjs/common';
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
