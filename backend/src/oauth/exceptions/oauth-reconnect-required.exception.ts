import { ConflictException } from '@nestjs/common';

/**
 * Indicates that the user must authorize an OAuth service again.
 *
 * This exception is raised when a provider rejects a refresh token
 * because the authorization grant is no longer valid.
 */
export class OAuthReconnectRequiredException extends ConflictException {
  constructor() {
    super('OAuth service requires reconnection');
  }
}
