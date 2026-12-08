import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

/**
 * Encrypts delegated OAuth tokens before database persistence.
 *
 * This adapter can be replaced by the shared SEC-CRYPTO service
 * without changing the OAuth authorization flow.
 */
@Injectable()
export class OAuthTokenCipherService {
  private readonly key: Buffer;

  constructor(private readonly config: ConfigService) {
    const keyHex = this.config.getOrThrow<string>('OAUTH_TOKEN_ENCRYPTION_KEY');
    if (!/^[0-9a-fA-F]{64}$/.test(keyHex)) {
      throw new Error(
        'OAUTH_TOKEN_ENCRYPTION_KEY must contain 64 hexadecimal characters',
      );
    }
    this.key = Buffer.from(keyHex, 'hex');
  }

  /**
   * Encrypts a token using AES-256-GCM and a random nonce.
   */
  encrypt(value: string): string {
    const iv = randomBytes(12);

    const cipher = createCipheriv('aes-256-gcm', this.key, iv);
    const encrypted = Buffer.concat([
      cipher.update(value, 'utf8'),
      cipher.final(),
    ]);
    const tag = cipher.getAuthTag();
    return [
      'v1',
      iv.toString('base64url'),
      tag.toString('base64url'),
      encrypted.toString('base64url'),
    ].join('.');
  }

  /**
   * Decrypts a previously encrypted OAuth token.
   */
  decrypt(value: string): string {
    const [version, ivPart, tagPart, encryptedPart] = value.split('.');

    if (version !== 'v1' || !ivPart || !tagPart || !encryptedPart) {
      throw new Error('Invalid encrypted OAuth token');
    }

    const decipher = createDecipheriv(
      'aes-256-gcm',
      this.key,
      Buffer.from(ivPart, 'base64url'),
    );

    decipher.setAuthTag(Buffer.from(tagPart, 'base64url'));

    return Buffer.concat([
      decipher.update(Buffer.from(encryptedPart, 'base64url')),
      decipher.final(),
    ]).toString('utf8');
  }
}
