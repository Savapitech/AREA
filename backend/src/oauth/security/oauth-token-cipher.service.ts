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

    const cipher = createCipheriv('aes-256-gcm', this.key, iv, {
      authTagLength: 16,
    });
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
    try {
      const parts = value.split('.');
      
      if (parts.length !== 4 || parts[0] !== 'v1') {
        throw new Error('Invalid encrypted OAuth token');
      }

      const iv = this.decode(parts[1]);
      const tag = this.decode(parts[2]);
      const encrypted = this.decode(parts[3]);

      if (iv.length !== 12 || tag.length !== 16 || encrypted.length === 0) {
        throw new Error('Invalid encrypted OAuth token');
      }

      const decipher = createDecipheriv('aes-256-gcm', this.key, iv, {
        authTagLength: 16,
      });

      decipher.setAuthTag(tag);
      return Buffer.concat([
      decipher.update(encrypted),
      decipher.final(),
      ]).toString('utf8');
    } catch {
      throw new Error('OAuth token decryption failed');
    }
  }

 /**
   * Decodes a canonical base64url component.
   *
   * Rejects malformed or non-canonical encodings.
   */
  private decode(value: string): Buffer {
    if (!/^[A-Za-z0-9_-]+$/.test(value)) {
      throw new Error('Invalid base64url component');
    }
    const decoded = Buffer.from(value, 'base64url');
    if (decoded.toString('base64url') !== value) {
      throw new Error('Invalid base64url component');
    }
    return decoded;
  }
}
