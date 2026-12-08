import { BadRequestException } from '@nestjs/common';
import { createHash } from 'crypto';
import { EmailVerificationService } from './email-verification.service';
import { User } from '../users/entities/user.entity';

const mockSendMail = jest.fn();

jest.mock('nodemailer', () => ({
  createTransport: () => ({ sendMail: mockSendMail }),
}));

const VALID_TOKEN = 'a'.repeat(64);
const THIRTY_MINUTES_MS = 1800000;

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

type StoredToken = { userId: string; tokenHash: string; expiresAt: Date };

describe('EmailVerificationService', () => {
  const config = {
    getOrThrow: (key: string) => {
      const values: Record<string, string> = {
        SMTP_HOST: 'localhost',
        SMTP_PORT: '1025',
        SMTP_FROM: 'noreply@area.dev',
        FRONTEND_URL: 'http://localhost:5173/',
      };
      return values[key];
    },
  };
  const tokensRepository = {
    create: (token: StoredToken) => token,
    save: jest.fn(async (token: StoredToken) => token),
  };

  let stored: StoredToken | null;
  const update = jest.fn();
  const remove = jest.fn();
  const manager = {
    update,
    getRepository: () => ({
      delete: remove,
      createQueryBuilder: () => {
        let wanted = '';
        const builder = {
          setLock: () => builder,
          where: (_query: string, params: { tokenHash: string }) => {
            wanted = params.tokenHash;
            return builder;
          },
          getOne: async () => (stored?.tokenHash === wanted ? stored : null),
        };
        return builder;
      },
    }),
  };
  const dataSource = {
    transaction: async (work: (m: typeof manager) => Promise<void>) =>
      work(manager),
  };

  let service: EmailVerificationService;

  beforeEach(() => {
    jest.clearAllMocks();
    stored = null;
    remove.mockImplementation(async () => {
      stored = null;
    });
    service = new EmailVerificationService(
      config as never,
      tokensRepository as never,
      dataSource as never,
    );
  });

  describe('sendVerificationEmail', () => {
    it('stores only the hash of the token and mails a link to the frontend', async () => {
      await service.sendVerificationEmail({
        id: 'user-1',
        email: 'new@area.dev',
      } as User);

      const saved = tokensRepository.save.mock.calls[0][0];
      const mail = mockSendMail.mock.calls[0][0];
      const token = /token=([0-9a-f]{64})/.exec(mail.text)?.[1] ?? '';

      expect(token).toHaveLength(64);
      expect(saved.tokenHash).toBe(sha256(token));
      expect(saved.tokenHash).not.toBe(token);
      expect(mail.to).toBe('new@area.dev');
      expect(mail.text).toContain(
        `http://localhost:5173/confirm?token=${token}`,
      );
    });

    it('makes the link expire after 30 minutes', async () => {
      const before = Date.now();
      await service.sendVerificationEmail({
        id: 'user-1',
        email: 'new@area.dev',
      } as User);

      const saved = tokensRepository.save.mock.calls[0][0];
      const lifetime = saved.expiresAt.getTime() - before;
      expect(lifetime).toBeGreaterThanOrEqual(THIRTY_MINUTES_MS);
      expect(lifetime).toBeLessThan(THIRTY_MINUTES_MS + 1000);
    });
  });

  describe('verifyEmail', () => {
    it('verifies the user and deletes their tokens', async () => {
      stored = {
        userId: 'user-1',
        tokenHash: sha256(VALID_TOKEN),
        expiresAt: new Date(Date.now() + 60_000),
      };

      await service.verifyEmail(VALID_TOKEN);

      expect(update).toHaveBeenCalledWith(
        User,
        { id: 'user-1' },
        { emailVerifiedAt: expect.any(Date) },
      );
      expect(remove).toHaveBeenCalledWith({ userId: 'user-1' });
    });

    it.each([
      ['a token with a wrong format', 'not-a-token'],
      ['an empty token', ''],
    ])('refuses %s', async (_, token) => {
      await expect(service.verifyEmail(token)).rejects.toThrow(
        BadRequestException,
      );
      expect(update).not.toHaveBeenCalled();
    });

    it('refuses an unknown token', async () => {
      await expect(service.verifyEmail(VALID_TOKEN)).rejects.toThrow(
        BadRequestException,
      );
      expect(update).not.toHaveBeenCalled();
    });

    it('refuses an expired token', async () => {
      stored = {
        userId: 'user-1',
        tokenHash: sha256(VALID_TOKEN),
        expiresAt: new Date(Date.now() - 1000),
      };

      await expect(service.verifyEmail(VALID_TOKEN)).rejects.toThrow(
        BadRequestException,
      );
      expect(update).not.toHaveBeenCalled();
    });

    it('refuses a token used a second time', async () => {
      stored = {
        userId: 'user-1',
        tokenHash: sha256(VALID_TOKEN),
        expiresAt: new Date(Date.now() + 60_000),
      };

      await service.verifyEmail(VALID_TOKEN);
      await expect(service.verifyEmail(VALID_TOKEN)).rejects.toThrow(
        BadRequestException,
      );
    });
  });
});
