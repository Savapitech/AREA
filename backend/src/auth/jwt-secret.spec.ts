import { ConfigService } from '@nestjs/config';
import { MIN_JWT_SECRET_LENGTH, readJwtSecret } from './jwt-secret';

function configWith(value: string | undefined): ConfigService {
  return new ConfigService(value === undefined ? {} : { JWT_SECRET: value });
}

describe('readJwtSecret', () => {
  it('returns a long enough secret', () => {
    const secret = 'a'.repeat(MIN_JWT_SECRET_LENGTH);

    expect(readJwtSecret(configWith(secret))).toBe(secret);
  });

  it.each([undefined, '', '   ', 'short'])(
    'refuses a missing or short secret (%p)',
    (value) => {
      expect(() => readJwtSecret(configWith(value))).toThrow(
        /JWT_SECRET must contain at least 32 characters/,
      );
    },
  );
});
