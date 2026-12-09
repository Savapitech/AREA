import { ConfigService } from '@nestjs/config';
import { randomBytes } from 'node:crypto';
import { OAuthTokenCipherService } from './oauth-token-cipher.service';

/**
 * Tests authenticated encryption of delegated OAuth tokens.
 */
describe('OAuthTokenCipherService', () => {
  let cipher: OAuthTokenCipherService;
  let key: string;

  /**
   * Creates a cipher using an isolated encryption key.
   */
  function createCipher(encryptionKey: string): OAuthTokenCipherService {
    return new OAuthTokenCipherService(
      new ConfigService({
        OAUTH_TOKEN_ENCRYPTION_KEY: encryptionKey,
      }),
    );
  }

  beforeEach(() => {
    key = randomBytes(32).toString('hex');
    cipher = createCipher(key);
  });

  it('encrypts and decrypts an access token', () => {
    const token = 'example-access-token';
    const encrypted = cipher.encrypt(token);

    expect(encrypted).not.toBe(token);
    expect(cipher.decrypt(encrypted)).toBe(token);
  });

  it('encrypts and decrypts a refresh token', () => {
    const token = 'example-refresh-token';
    const encrypted = cipher.encrypt(token);

    expect(encrypted).not.toBe(token);
    expect(cipher.decrypt(encrypted)).toBe(token);
  });

  it('does not expose plaintext in the encrypted payload', () => {
    const token = 'sensitive-oauth-token';

    expect(cipher.encrypt(token)).not.toContain(token);
  });

  it('generates a different IV for each encryption', () => {
    const token = 'same-token';

    const first = cipher.encrypt(token);
    const second = cipher.encrypt(token);

    expect(first).not.toBe(second);
    expect(first.split('.')[1]).not.toBe(second.split('.')[1]);

    expect(cipher.decrypt(first)).toBe(token);
    expect(cipher.decrypt(second)).toBe(token);
  });

  it('uses the expected encrypted payload format', () => {
    const encrypted = cipher.encrypt('example-token');
    const parts = encrypted.split('.');

    expect(parts).toHaveLength(4);
    expect(parts[0]).toBe('v1');
    expect(Buffer.from(parts[1], 'base64url')).toHaveLength(12);
    expect(Buffer.from(parts[2], 'base64url')).toHaveLength(16);
  });

  it('rejects ciphertext modified by one byte', () => {
    const encrypted = cipher.encrypt('example-token');
    const parts = encrypted.split('.');

    const ciphertext = Buffer.from(parts[3], 'base64url');

    ciphertext[0] ^= 0x01;

    parts[3] = ciphertext.toString('base64url');

    expect(() => cipher.decrypt(parts.join('.'))).toThrow(
      'OAuth token decryption failed',
    );
  });

  it('rejects a modified authentication tag', () => {
    const encrypted = cipher.encrypt('example-token');
    const parts = encrypted.split('.');

    const tag = Buffer.from(parts[2], 'base64url');

    tag[0] ^= 0x01;

    parts[2] = tag.toString('base64url');

    expect(() => cipher.decrypt(parts.join('.'))).toThrow(
      'OAuth token decryption failed',
    );
  });

  it('rejects a modified initialization vector', () => {
    const encrypted = cipher.encrypt('example-token');
    const parts = encrypted.split('.');

    const iv = Buffer.from(parts[1], 'base64url');

    iv[0] ^= 0x01;

    parts[1] = iv.toString('base64url');

    expect(() => cipher.decrypt(parts.join('.'))).toThrow(
      'OAuth token decryption failed',
    );
  });

  it('rejects a truncated authentication tag', () => {
    const encrypted = cipher.encrypt('example-token');
    const parts = encrypted.split('.');

    const tag = Buffer.from(parts[2], 'base64url');

    parts[2] = tag.subarray(0, 4).toString('base64url');

    expect(() => cipher.decrypt(parts.join('.'))).toThrow(
      'OAuth token decryption failed',
    );
  });

  it('rejects tokens encrypted with another key', () => {
    const encrypted = cipher.encrypt('example-token');

    const otherCipher = createCipher(
      randomBytes(32).toString('hex'),
    );

    expect(() => otherCipher.decrypt(encrypted)).toThrow(
      'OAuth token decryption failed',
    );
  });

  it('decrypts tokens using another instance with the same key', () => {
    const encrypted = cipher.encrypt('example-token');
    const otherCipher = createCipher(key);

    expect(otherCipher.decrypt(encrypted)).toBe('example-token');
  });

  it('rejects plaintext passed as ciphertext', () => {
    expect(() => cipher.decrypt('plaintext-token')).toThrow(
      'OAuth token decryption failed',
    );
  });

  it('rejects unsupported payload versions', () => {
    const parts = cipher.encrypt('example-token').split('.');

    parts[0] = 'v2';

    expect(() => cipher.decrypt(parts.join('.'))).toThrow(
      'OAuth token decryption failed',
    );
  });

  it('rejects additional payload components', () => {
    const encrypted = cipher.encrypt('example-token');

    expect(() => cipher.decrypt(`${encrypted}.extra`)).toThrow(
      'OAuth token decryption failed',
    );
  });

  it('rejects malformed base64url components', () => {
    const parts = cipher.encrypt('example-token').split('.');

    parts[3] = '!invalid!';

    expect(() => cipher.decrypt(parts.join('.'))).toThrow(
      'OAuth token decryption failed',
    );
  });

  it('rejects invalid encryption key lengths', () => {
    expect(() => createCipher('invalid-key')).toThrow(
      'OAUTH_TOKEN_ENCRYPTION_KEY',
    );
  });

  it('rejects non-hexadecimal encryption keys', () => {
    expect(() => createCipher('z'.repeat(64))).toThrow(
      'OAUTH_TOKEN_ENCRYPTION_KEY',
    );
  });

  it('rejects an empty encryption key', () => {
    expect(() => createCipher('')).toThrow(
      'OAUTH_TOKEN_ENCRYPTION_KEY',
    );
  });
});
