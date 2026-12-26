import type { INestApplication } from '@nestjs/common';
import {
  ConflictException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import supertest from 'supertest';
import { AuthService } from '../auth.service';
import { JwtAuthGuard } from '../guards/jwt-auth.guard';
import { User } from '../../users/entities/user.entity';
import { GoogleAuthController } from './google-auth.controller';
import { GoogleAuthService } from './google-auth.service';

const SECRET = 'google-controller-test-secret-with-at-least-32-characters';
const IDENTITY = { providerUserId: 'google-subject', email: 'google@area.dev' };

describe('GoogleAuthController HTTP', () => {
  const handler = jest.fn();
  const getAuth = jest.fn();
  const getIdentity = jest.fn();
  const loginGoogle = jest.fn();
  const linkGoogle = jest.fn();
  const jwt = new JwtService({ secret: SECRET });
  const users = new Map([
    [
      'area-a',
      { id: 'area-a', email: 'a@area.dev', emailVerifiedAt: new Date() },
    ],
    [
      'area-b',
      { id: 'area-b', email: 'b@area.dev', emailVerifiedAt: new Date() },
    ],
    [
      'unverified',
      { id: 'unverified', email: 'unverified@area.dev', emailVerifiedAt: null },
    ],
  ]);
  let app: INestApplication;
  let tokenA: string;
  let tokenB: string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [GoogleAuthController],
      providers: [
        { provide: GoogleAuthService, useValue: { getAuth, getIdentity } },
        { provide: AuthService, useValue: { loginGoogle, linkGoogle } },
        { provide: JwtService, useValue: jwt },
        {
          provide: getRepositoryToken(User),
          useValue: {
            findOne: async ({ where }: { where: { id: string } }) =>
              users.get(where.id) ?? null,
          },
        },
        JwtAuthGuard,
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    await app.init();
    tokenA = await jwt.signAsync({ sub: 'area-a' });
    tokenB = await jwt.signAsync({ sub: 'area-b' });
  });

  beforeEach(() => {
    jest.resetAllMocks();
    getAuth.mockReturnValue({ handler });
    getIdentity.mockResolvedValue(IDENTITY);
    loginGoogle.mockResolvedValue({
      access_token: 'area-token',
      token_type: 'Bearer',
      expires_in: 3600,
    });
    linkGoogle.mockResolvedValue(undefined);
  });

  afterAll(async () => {
    await app.close();
  });

  it('does not initialize Better Auth when the Nest application starts', () => {
    expect(getAuth).not.toHaveBeenCalled();
  });

  it('forwards a parsed sign-in body and preserves both OAuth cookies', async () => {
    let forwardedBody: unknown;
    handler.mockImplementation(async (request: Request) => {
      forwardedBody = await request.json();
      const headers = new Headers({ 'content-type': 'application/json' });
      headers.append('set-cookie', 'area-google.oauth_state=state; HttpOnly');
      headers.append('set-cookie', 'area-google.extra=value; HttpOnly');
      return new Response(
        JSON.stringify({
          url: 'https://accounts.google.com/',
          redirect: false,
        }),
        { headers },
      );
    });

    const response = await supertest(app.getHttpServer())
      .post('/auth/oidc/sign-in/social')
      .send({
        provider: 'google',
        callbackURL: 'http://localhost:3001/',
        disableRedirect: true,
      });

    expect(response.status).toBe(200);
    expect(forwardedBody).toEqual({
      provider: 'google',
      callbackURL: 'http://localhost:3001/',
      disableRedirect: true,
    });
    expect(response.headers['set-cookie']).toHaveLength(2);
    expect(response.body.url).toBe('https://accounts.google.com/');
    expect(loginGoogle).not.toHaveBeenCalled();
  });

  it('forwards callback parameters and cookies and preserves the redirect', async () => {
    handler.mockImplementation(async (request: Request) => {
      const url = new URL(request.url);
      expect(url.pathname).toBe('/auth/oidc/callback/google');
      expect(url.searchParams.get('code')).toBe('test-code');
      expect(url.searchParams.get('state')).toBe('test-state');
      expect(request.headers.get('cookie')).toBe(
        'area-google.oauth_state=state',
      );
      return new Response(null, {
        status: 302,
        headers: {
          location: 'http://localhost:3001/',
          'set-cookie': 'area-google.session_token=session; HttpOnly',
        },
      });
    });

    const response = await supertest(app.getHttpServer())
      .get('/auth/oidc/callback/google?code=test-code&state=test-state')
      .set('Cookie', 'area-google.oauth_state=state');

    expect(response.status).toBe(302);
    expect(response.headers.location).toBe('http://localhost:3001/');
    expect(response.headers['set-cookie']).toEqual([
      'area-google.session_token=session; HttpOnly',
    ]);
    expect(loginGoogle).not.toHaveBeenCalled();
  });

  it.each([
    ['post', '/auth/oidc/sign-in/social'],
    ['get', '/auth/oidc/callback/google'],
  ] as const)(
    'returns 503 for %s %s when Google is not configured',
    async (method, path) => {
      getAuth.mockImplementation(() => {
        throw new ServiceUnavailableException(
          'Google authentication is not configured.',
        );
      });

      const response = await supertest(app.getHttpServer())[method](path);

      expect(response.status).toBe(503);
      expect(handler).not.toHaveBeenCalled();
    },
  );

  it('completes sign-in using only the verified identity', async () => {
    const response = await supertest(app.getHttpServer())
      .post('/auth/oidc/complete')
      .set('Cookie', 'area-google.session_token=session')
      .send({ providerUserId: 'forged-subject', email: 'attacker@area.dev' });

    expect(response.status).toBe(201);
    expect(response.body).toEqual({
      access_token: 'area-token',
      token_type: 'Bearer',
      expires_in: 3600,
    });
    expect(getIdentity.mock.calls[0][0].headers.cookie).toBe(
      'area-google.session_token=session',
    );
    expect(loginGoogle).toHaveBeenCalledWith(IDENTITY);
  });

  it('does not request an AREA token when the Google identity is invalid', async () => {
    getIdentity.mockRejectedValue(
      new UnauthorizedException('Invalid Google identity.'),
    );

    const response = await supertest(app.getHttpServer()).post(
      '/auth/oidc/complete',
    );

    expect(response.status).toBe(401);
    expect(response.body).not.toHaveProperty('access_token');
    expect(loginGoogle).not.toHaveBeenCalled();
  });

  it('returns 409 without a token when the existing local account requires explicit linking', async () => {
    loginGoogle.mockRejectedValue(
      new ConflictException('Log in to link Google.'),
    );

    const response = await supertest(app.getHttpServer()).post(
      '/auth/oidc/complete',
    );

    expect(response.status).toBe(409);
    expect(response.body).not.toHaveProperty('access_token');
  });

  it('returns 503 from completion when Google is not configured', async () => {
    getIdentity.mockRejectedValue(
      new ServiceUnavailableException(
        'Google authentication is not configured.',
      ),
    );

    const response = await supertest(app.getHttpServer()).post(
      '/auth/oidc/complete',
    );

    expect(response.status).toBe(503);
    expect(loginGoogle).not.toHaveBeenCalled();
  });

  it('requires an AREA token before reading Google cookies or linking an account', async () => {
    const response = await supertest(app.getHttpServer())
      .post('/auth/oidc/link')
      .set('Cookie', 'area-google.session_token=session');

    expect(response.status).toBe(401);
    expect(getIdentity).not.toHaveBeenCalled();
    expect(linkGoogle).not.toHaveBeenCalled();
  });

  it.each(['invalid', 'expired', 'unverified', 'missing-user'])(
    'refuses an %s AREA token before reading the Google identity',
    async (kind) => {
      let token = 'not-a-jwt';
      if (kind === 'expired') {
        token = await jwt.signAsync({
          sub: 'area-a',
          exp: Math.floor(Date.now() / 1000) - 60,
        });
      } else if (kind === 'unverified' || kind === 'missing-user') {
        token = await jwt.signAsync({ sub: kind });
      }

      const response = await supertest(app.getHttpServer())
        .post('/auth/oidc/link')
        .set('Authorization', `Bearer ${token}`);

      expect(response.status).toBe(401);
      expect(getIdentity).not.toHaveBeenCalled();
      expect(linkGoogle).not.toHaveBeenCalled();
    },
  );

  it('links the Google identity to the JWT user, ignoring a forged target in the body', async () => {
    const response = await supertest(app.getHttpServer())
      .post('/auth/oidc/link')
      .set('Authorization', `Bearer ${tokenB}`)
      .set('Cookie', 'area-google.session_token=session')
      .send({ userId: 'area-a', providerUserId: 'forged-subject' });

    expect(response.status).toBe(204);
    expect(response.text).toBe('');
    expect(linkGoogle).toHaveBeenCalledWith('area-b', IDENTITY);
    expect(getIdentity.mock.calls[0][0].headers.cookie).toBe(
      'area-google.session_token=session',
    );
  });

  it('requires a valid Google session even when the AREA JWT is valid', async () => {
    getIdentity.mockRejectedValue(
      new UnauthorizedException('Invalid Google identity.'),
    );

    const response = await supertest(app.getHttpServer())
      .post('/auth/oidc/link')
      .set('Authorization', `Bearer ${tokenA}`);

    expect(response.status).toBe(401);
    expect(linkGoogle).not.toHaveBeenCalled();
  });

  it('returns 409 when the identity belongs to another AREA account', async () => {
    linkGoogle.mockRejectedValue(
      new ConflictException('Google is already linked.'),
    );

    const response = await supertest(app.getHttpServer())
      .post('/auth/oidc/link')
      .set('Authorization', `Bearer ${tokenA}`);

    expect(response.status).toBe(409);
    expect(linkGoogle).toHaveBeenCalledWith('area-a', IDENTITY);
  });

  it.each(['/auth/oidc/link-social', '/auth/oidc/sign-up/email'])(
    'does not expose the unrelated Better Auth endpoint %s',
    async (path) => {
      const response = await supertest(app.getHttpServer()).post(path).send({});

      expect(response.status).toBe(404);
      expect(getAuth).not.toHaveBeenCalled();
    },
  );

  it('stores and consumes one-time mobile tickets via shared Redis across replicas', async () => {
    const store = new Map<string, string>();
    const redisClient = {
      set: jest.fn(async (key: string, value: string) => {
        store.set(key, value);
        return 'OK';
      }),
      get: jest.fn(async (key: string) => store.get(key) ?? null),
      del: jest.fn(async (key: string) => (store.delete(key) ? 1 : 0)),
    };
    const fakeQueue = {
      getBackend: () => ({ client: Promise.resolve(redisClient) }),
    };

    const replicaA = new GoogleAuthController(
      { getAuth, getIdentity } as unknown as GoogleAuthService,
      { loginGoogle, linkGoogle } as unknown as AuthService,
      fakeQueue as never,
    );
    const replicaB = new GoogleAuthController(
      { getAuth, getIdentity } as unknown as GoogleAuthService,
      { loginGoogle, linkGoogle } as unknown as AuthService,
      fakeQueue as never,
    );

    let redirectLocation = '';
    await replicaA.mobileCallback(
      {} as never,
      {
        redirect: (_status: number, url: string) => {
          redirectLocation = url;
        },
      } as never,
    );

    const ticket = new URL(redirectLocation).searchParams.get('ticket');
    expect(ticket).toBeTruthy();

    const exchanged = await replicaB.exchangeMobileTicket({ ticket });
    expect(exchanged).toEqual({
      access_token: 'area-token',
      token_type: 'Bearer',
      expires_in: 3600,
    });

    await expect(replicaA.exchangeMobileTicket({ ticket })).rejects.toThrow(
      UnauthorizedException,
    );
  });
});
