import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { OAuthProvider } from '../interfaces/oauth-provider.inteface';

const SERVICE_NAME = /^[a-z][a-z0-9_]*$/;

/**
 * Stores the OAuth providers supported by the backend.
 * Service modules register their providers during initialization.
 */

@Injectable()
export class OAuthProviderRegistry {
  private readonly logger = new Logger(OAuthProviderRegistry.name);

  private readonly providers = new Map<string, OAuthProvider>();

  private readonly unavailable = new Set<string>();

  /**
   * Registers an OAuth provider.
   * Throws if the provider name is invalid or already registered.
   * Skips registration with a warning if any OAuth URL is insecure.
   */
  register(provider: OAuthProvider): void {
    if (!SERVICE_NAME.test(provider.name)) {
      throw new Error(`${provider.name}: invalid 0Auth provider name`);
    }

    if (this.providers.has(provider.name)) {
      throw new Error(`${provider.name}: OAuth provider already registered`);
    }

    const authorizationUrl = new URL(provider.authorizationUrl);
    const tokenUrl = new URL(provider.tokenUrl);
    const redirectUri = new URL(provider.redirectUri);

    for (const url of [authorizationUrl, tokenUrl, redirectUri]) {
      if (
        url.protocol !== 'https:' &&
        !(
          url.protocol === 'http:' &&
          ['localhost', '127.0.0.1'].includes(url.hostname)
        )
      ) {
        this.logger.warn(
          `${provider.name}: OAuth provider disabled due to insecure OAuth URL (${url.origin}). Use HTTPS or localhost`,
        );
        this.unavailable.add(provider.name);
        return;
      }
    }

    this.providers.set(provider.name, provider);
  }

  /**
   * Records a service whose provider could not be built, for example
   * because its credentials are not set, so the clients can show it.
   */
  markUnavailable(serviceName: string): void {
    if (!this.providers.has(serviceName)) {
      this.unavailable.add(serviceName);
    }
  }

  /**
   * Returns a registered provider by its service name.
   */
  get(serviceName: string): OAuthProvider {
    const provider = this.providers.get(serviceName);

    if (!provider) {
      throw new NotFoundException(`OAuth provider '${serviceName}' not found`);
    }

    return provider;
  }

  /**
   * Returns the names of all registered OAuth providers.
   */
  all(): string[] {
    return [...this.providers.keys()].sort();
  }

  /**
   * Returns the names of the OAuth services that are not configured.
   */
  allUnavailable(): string[] {
    return [...this.unavailable].sort();
  }
}
