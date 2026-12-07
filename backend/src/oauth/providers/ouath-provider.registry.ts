import { Injectable, NotFoundException } from "@nestjs/common";
import { OnModuleInit } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { OAuthProvider } from "../interfaces/oauth-provider.inteface";

const SERVICE_NAME = /^[a-z][a-z0-9_]*$/;

/**
 * Stores the OAuth providers supported by the backend.
 * Service modules register their providers during initialization.
 */

@Injectable()
export class OAuthProviderRegistry implements OnModuleInit {
  constructor(
    private readonly config: ConfigService,
  ) {}
  
  /**
   * Registers development-only OAuth providers when the module starts.
   * Mock providers must never be enabled in production.
   */
  onModuleInit(): void {
    if (this.config.get<string>('NODE_ENV') === 'production' ||
        this.config.get<string>('ENABLE_MOCK_OAUTH') !== 'true') {
      return;
    }

    const port = this.config.get<string>('PORT') ?? '4242';
    const baseUrl = `http://localhost:${port}`;
    this.register({
      name: 'mock',
      authorizationUrl: `${baseUrl}/oauth/mock-provider/authorize`,
      tokenUrl: `${baseUrl}/oauth/mock-provider/token`,
      clientId: 'area-mock-client',
      redirectUri: `${baseUrl}/oauth/mock/callback`,
      scopes: ['profile', 'email'],
      supportsPkce: true,
    });
  }



  private readonly providers = new Map<string, OAuthProvider>();

  /**
   * Registers an OAuth provider.
   * Throws if the provider name is invalid or already registered.
   */
  register(provider: OAuthProvider): void {
    if (!SERVICE_NAME.test(provider.name)) {
      throw new Error(`${provider.name}: invalid 0Auth provider name`,);
    }

    if (this.providers.has(provider.name)) {
      throw new Error(`${provider.name}: OAuth provider already registered`,);
    }

    const authorizationUrl = new URL(provider.authorizationUrl);
    const tokenUrl = new URL(provider.tokenUrl);
    const redirectUri = new URL(provider.redirectUri);

    for (const url of [authorizationUrl, tokenUrl, redirectUri]) {
      if (url.protocol !== 'https:' && !(url.protocol === 'http:' &&
          ['localhost', '127.0.0.1'].includes(url.hostname))) {
        throw new Error(`${provider.name}: insecure OAuth URL`,);
      }
    }

    this.providers.set(provider.name, provider);
  }

  /**
   * Returns a registered provider by its service name.
   */
  get(serviceName: string): OAuthProvider {
    const provider = this.providers.get(serviceName);

    if (!provider) {
      throw new NotFoundException(`OAuth provider '${serviceName}' not found`,);
    }

    return provider;
  }

  /**
   * Returns the names of all registered OAuth providers.
   */
  all(): string[] {
    return [...this.providers.keys()].sort();
  }

}
