import { UnauthorizedException, type ExecutionContext } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { JwtAuthGuard } from './jwt-auth.guard';
import type { User } from '../../users/entities/user.entity';

const SECRET = 'test-secret-long-enough-for-hs256-signatures';
const jwt = new JwtService({ secret: SECRET });

const users = new Map<string, Partial<User>>([
  [
    'verified',
    { id: 'verified', email: 'verified@area.dev', emailVerifiedAt: new Date() },
  ],
  [
    'unverified',
    { id: 'unverified', email: 'unverified@area.dev', emailVerifiedAt: null },
  ],
]);

const usersRepository = {
  findOne: async ({ where }: { where: { id: string } }) =>
    users.get(where.id) ?? null,
};

function contextWith(authorization?: string) {
  const request: { headers: { authorization?: string }; user?: unknown } = {
    headers: { authorization },
  };
  const context = {
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
  return { context, request };
}

function nowInSeconds(): number {
  return Math.floor(Date.now() / 1000);
}

function encode(value: object): string {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

describe('JwtAuthGuard', () => {
  const guard = new JwtAuthGuard(jwt, usersRepository as never);

  async function expectRefused(authorization?: string) {
    const { context } = contextWith(authorization);
    await expect(guard.canActivate(context)).rejects.toThrow(
      UnauthorizedException,
    );
  }

  it('accepts a valid token and attaches the user to the request', async () => {
    const token = await jwt.signAsync(
      { sub: 'verified', exp: nowInSeconds() + 3600 },
      { algorithm: 'HS256' },
    );
    const { context, request } = contextWith(`Bearer ${token}`);

    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(request.user).toEqual({
      id: 'verified',
      email: 'verified@area.dev',
    });
  });

  it('refuses an expired token', async () => {
    const token = await jwt.signAsync(
      { sub: 'verified', exp: nowInSeconds() - 60 },
      { algorithm: 'HS256' },
    );
    await expectRefused(`Bearer ${token}`);
  });

  it('refuses a request without a token', async () => {
    await expectRefused(undefined);
  });

  it('refuses another authorization scheme', async () => {
    await expectRefused('Basic dXNlcjpwYXNzd29yZA==');
  });

  it('refuses a token signed with another secret', async () => {
    const other = new JwtService({
      secret: 'another-secret-of-the-same-length-xx',
    });
    const token = await other.signAsync({ sub: 'verified' });
    await expectRefused(`Bearer ${token}`);
  });

  it('refuses an unsigned token (alg none)', async () => {
    const token = `${encode({ alg: 'none', typ: 'JWT' })}.${encode({ sub: 'verified' })}.`;
    await expectRefused(`Bearer ${token}`);
  });

  it('refuses a user whose email is not verified', async () => {
    const token = await jwt.signAsync({ sub: 'unverified' });
    await expectRefused(`Bearer ${token}`);
  });

  it('refuses a token of a user that no longer exists', async () => {
    const token = await jwt.signAsync({ sub: 'deleted' });
    await expectRefused(`Bearer ${token}`);
  });
});
