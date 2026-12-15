import {
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import { Pool } from 'pg';
import { createGoogleAuth } from './google-auth.config';
import { GoogleAuthService } from './google-auth.service';

jest.mock('./google-auth.config', () => ({ createGoogleAuth: jest.fn() }));

const CONFIG = {
  API_URL: 'http://localhost:3000',
  FRONTEND_URL: 'http://localhost:3001',
  BETTER_AUTH_SECRET: 'test-secret-with-at-least-32-characters',
  GOOGLE_CLIENT_ID: 'test-client-id',
  GOOGLE_CLIENT_SECRET: 'test-client-secret',
};

const DB_CONFIG = {
  DB_HOST: 'localhost',
  DB_PORT: '5432',
  DB_USER: 'test-user',
  DB_PASSWORD: 'test-password',
  DB_NAME: 'test-database',
};

const services: GoogleAuthService[] = [];

function createService(config: ConfigService): GoogleAuthService {
  const service = new GoogleAuthService(config);
  services.push(service);
  return service;
}

afterEach(async () => {
  await Promise.all(
    services.splice(0).map((service) => service.onModuleDestroy()),
  );
});

describe('GoogleAuthService configuration', () => {
  beforeEach(() => jest.resetAllMocks());

  it('can be constructed without Google settings and refuses Google requests with 503', async () => {
    const config = new ConfigService();
    const get = jest.spyOn(config, 'get').mockReturnValue(undefined);
    const service = createService(config);

    expect(get).not.toHaveBeenCalled();
    expect(createGoogleAuth).not.toHaveBeenCalled();
    expect(() => service.getAuth()).toThrow(ServiceUnavailableException);
    await expect(
      service.getIdentity({ headers: {} } as Request),
    ).rejects.toThrow(ServiceUnavailableException);
    expect(createGoogleAuth).not.toHaveBeenCalled();
  });

  it('creates one shared Better Auth instance on first use', () => {
    const auth = { api: {} };
    (createGoogleAuth as jest.Mock).mockReturnValue(auth);
    const service = createService(
      new ConfigService({ ...CONFIG, ...DB_CONFIG }),
    );

    expect(createGoogleAuth).not.toHaveBeenCalled();
    expect(service.getAuth()).toBe(auth);
    expect(service.getAuth()).toBe(auth);
    expect(createGoogleAuth).toHaveBeenCalledTimes(1);
    expect(createGoogleAuth).toHaveBeenCalledWith(
      CONFIG.API_URL,
      CONFIG.FRONTEND_URL,
      CONFIG.BETTER_AUTH_SECRET,
      CONFIG.GOOGLE_CLIENT_ID,
      CONFIG.GOOGLE_CLIENT_SECRET,
      expect.any(Pool),
    );
    const pool = (createGoogleAuth as jest.Mock).mock.calls[0][5] as Pool;
    expect(pool.options).toMatchObject({
      host: DB_CONFIG.DB_HOST,
      port: 5432,
      user: DB_CONFIG.DB_USER,
      password: DB_CONFIG.DB_PASSWORD,
      database: DB_CONFIG.DB_NAME,
      connectionTimeoutMillis: 10_000,
    });
  });

  it.each(Object.keys(CONFIG))('refuses a blank %s setting', (key) => {
    const config = new ConfigService({ ...CONFIG, [key]: '   ' });
    const service = createService(config);

    expect(() => service.getAuth()).toThrow(ServiceUnavailableException);
    expect(createGoogleAuth).not.toHaveBeenCalled();
  });

  it('refuses a secret shorter than 32 characters', () => {
    const service = createService(
      new ConfigService({ ...CONFIG, BETTER_AUTH_SECRET: 'a'.repeat(31) }),
    );

    expect(() => service.getAuth()).toThrow(ServiceUnavailableException);
    expect(createGoogleAuth).not.toHaveBeenCalled();
  });
});

describe('GoogleAuthService.getIdentity', () => {
  const getSession = jest.fn();
  const listUserAccounts = jest.fn();
  const request = {
    headers: { cookie: 'area-google.session_token=test-session' },
    body: { providerUserId: 'forged-subject', email: 'attacker@area.dev' },
  } as unknown as Request;
  let service: GoogleAuthService;

  beforeEach(() => {
    jest.resetAllMocks();
    (createGoogleAuth as jest.Mock).mockReturnValue({
      api: { getSession, listUserAccounts },
    });
    service = createService(new ConfigService({ ...CONFIG, ...DB_CONFIG }));
    getSession.mockResolvedValue({
      user: {
        id: 'better-auth-user',
        email: '  Verified@AREA.dev ',
        emailVerified: true,
      },
    });
    listUserAccounts.mockResolvedValue([
      {
        providerId: 'google',
        userId: 'better-auth-user',
        accountId: 'google-subject',
      },
    ]);
  });

  it('uses the verified provider identity, ignoring identity fields in the request body', async () => {
    await expect(service.getIdentity(request)).resolves.toEqual({
      providerUserId: 'google-subject',
      email: 'verified@area.dev',
    });
    const headers = getSession.mock.calls[0][0].headers as Headers;
    expect(headers.get('cookie')).toBe(request.headers.cookie);
    expect(listUserAccounts).toHaveBeenCalledWith({ headers });
  });

  it.each([
    ['no session', null],
    [
      'an unverified email',
      { user: { email: 'user@area.dev', emailVerified: false } },
    ],
    ['an empty email', { user: { email: '', emailVerified: true } }],
  ])('refuses %s before reading accounts', async (_, session) => {
    getSession.mockResolvedValue(session);

    await expect(service.getIdentity(request)).rejects.toThrow(
      UnauthorizedException,
    );
    expect(listUserAccounts).not.toHaveBeenCalled();
  });

  it.each([
    ['no linked accounts', []],
    [
      'another provider',
      [
        {
          providerId: 'github',
          userId: 'better-auth-user',
          accountId: 'subject',
        },
      ],
    ],
    [
      'another session user',
      [{ providerId: 'google', userId: 'another-user', accountId: 'subject' }],
    ],
    [
      'an empty Google subject',
      [{ providerId: 'google', userId: 'better-auth-user', accountId: '' }],
    ],
  ])('refuses %s', async (_, accounts) => {
    listUserAccounts.mockResolvedValue(accounts);

    await expect(service.getIdentity(request)).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('selects only the Google account belonging to the authenticated session user', async () => {
    listUserAccounts.mockResolvedValue([
      {
        providerId: 'google',
        userId: 'another-user',
        accountId: 'wrong-google-subject',
      },
      {
        providerId: 'github',
        userId: 'better-auth-user',
        accountId: 'github-subject',
      },
      {
        providerId: 'google',
        userId: 'better-auth-user',
        accountId: 'right-google-subject',
      },
    ]);

    await expect(service.getIdentity(request)).resolves.toHaveProperty(
      'providerUserId',
      'right-google-subject',
    );
  });

  it('does not accept an identity when Better Auth rejects the session', async () => {
    const failure = new UnauthorizedException('Invalid session');
    getSession.mockRejectedValue(failure);

    await expect(service.getIdentity(request)).rejects.toBe(failure);
    expect(listUserAccounts).not.toHaveBeenCalled();
  });

  it('does not accept an identity when the account lookup fails', async () => {
    const failure = new Error('account lookup failed');
    listUserAccounts.mockRejectedValue(failure);

    await expect(service.getIdentity(request)).rejects.toBe(failure);
  });
});
