import { Injectable } from '@nestjs/common';
import { OauthStateService } from './oauth-state.service';
import { OauthTicketService } from './oauth-ticket.service';
import { OAuthProviderRegistry } from './providers/oauth-provider.registry';
import type { OAuthProvider } from './interfaces/oauth-provider.inteface';
import type { ConsumedOAuthState } from './oauth-state.service';
import type { OAuthClient } from './entities/oauth-state.entity';
import {
  generateCodeChallenge,
  generateCodeVerifier,
} from './utils/oauth-crypto';
import { OAuthTokenService } from './oauth-token.service';
import type { OAuthTokens } from './interfaces/oauth-provider.inteface';
import { OAuthConnectionService } from './oauth-connection.service';
import { ServiceConnectionDto } from './dto/service-connection.dto';

/**
 * Data required to complete an OAuth authorization request.
 */
export interface OAuthAuthorizationResult {
  authorizationUrl: string;
  state: string;
  codeVerifier: string | null;
  callbackService?: string;
}

/**
 * Coordinates OAuth 2.0 authorization flows for external services.
 * Provider-specific settings are resolved through the registry.
 */
@Injectable()
export class OauthService {
  constructor(
    private readonly stateService: OauthStateService,
    private readonly providerRegistry: OAuthProviderRegistry,
    private readonly tokenService: OAuthTokenService,
    private readonly connectionService: OAuthConnectionService,
    private readonly ticketService?: OauthTicketService,
  ) {}

  /**
   * Starts an OAuth authorization flow for an authenticated AREA user.
   *
   * Generates an authorization state and PKCE parameters when supported.
   * The raw state and verifier must be kept in the user's browser until
   * the provider redirects back to AREA.
   *
   * @param userId - Authenticated AREA user ID.
   * @param serviceName - Registered OAuth provider name.
   * @param client - Client surface initiating the flow ('web' or 'mobile').
   * @returns Provider authorization URL and temporary security values.
   */
  async connect(
    userId: string,
    serviceName: string,
    client: OAuthClient = 'web',
  ): Promise<OAuthAuthorizationResult> {
    const provider = this.providerRegistry.get(serviceName);

    let codeVerifier: string | null = null;
    let codeChallenge: string | null = null;

    if (provider.supportsPkce) {
      codeVerifier = generateCodeVerifier();
      codeChallenge = generateCodeChallenge(codeVerifier);
    }

    const state = await this.stateService.create(
      userId,
      provider.connectionName ?? serviceName,
      null,
      client,
    );
    const url = new URL(provider.authorizationUrl);
    for (const [key, value] of Object.entries(
      provider.authorizationParams ?? {},
    )) {
      url.searchParams.set(key, value);
    }
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('client_id', provider.clientId);
    url.searchParams.set('redirect_uri', provider.redirectUri);
    url.searchParams.set('state', state);

    if (provider.scopes.length > 0) {
      url.searchParams.set('scope', provider.scopes.join(' '));
    }

    if (codeChallenge) {
      url.searchParams.set('code_challenge', codeChallenge);
      url.searchParams.set('code_challenge_method', 'S256');
    }

    return {
      authorizationUrl: url.toString(),
      state,
      codeVerifier,
      ...(provider.connectionName ? { callbackService: provider.connectionName} : {}),
    };
  }

  /**
   * Creates a single-use start ticket for a mobile OAuth connection.
   * Verifies that the requested provider is registered before issuing the ticket.
   */
  async createMobileStartTicket(
    userId: string,
    serviceName: string,
  ): Promise<string> {
    this.providerRegistry.get(serviceName);
    if (!this.ticketService) {
      throw new Error('OauthTicketService is not configured');
    }
    return this.ticketService.create(userId, serviceName);
  }

  /**
   * Redeems a mobile start ticket in the system browser and initializes
   * the provider authorization flow with client='mobile'.
   */
  async startMobileConnection(
    ticket: string,
    serviceName: string,
  ): Promise<OAuthAuthorizationResult> {
    this.providerRegistry.get(serviceName);
    if (!this.ticketService) {
      throw new Error('OauthTicketService is not configured');
    }
    const consumed = await this.ticketService.consume(ticket, serviceName);
    return this.connect(consumed.userId, consumed.serviceName, 'mobile');
  }

  /**
   * Returns the OAuth configuration of a registered service.
   *
   * @param serviceName - OAuth provider identifier.
   */
  getProvider(serviceName: string): OAuthProvider {
    return this.providerRegistry.get(serviceName);
  }

  /**
   * Validates and consumes a pending OAuth authorization state.
   *
   * A consumed state cannot be reused, even if the provider
   * sends the same authorization callback multiple times.
   *
   * @param state - State returned by the OAuth provider.
   * @param serviceName - Expected provider identifier.
   */
  async consumeState(
    state: string,
    serviceName: string,
  ): Promise<ConsumedOAuthState> {
    return this.stateService.consume(state, serviceName);
  }

  /**
   * Exchanges an authorization code and stores the delegated tokens.
   *
   * The provider is resolved through the registry, allowing
   * the same flow to be reused across multiple services.
   */
  async completeConnection(
    userId: string,
    serviceName: string,
    code: string,
    codeVerifier: string | null,
  ): Promise<void> {
    const provider = this.providerRegistry.get(serviceName);
    const tokens: OAuthTokens = await this.tokenService.exchangeCode(
      provider,
      code,
      codeVerifier,
    );

    await this.connectionService.saveTokens(userId, provider.connectionName ?? serviceName, tokens);
  }

  /**
   * Disconnects an OAuth service owned by an AREA user.
   *
   * Delegates token revocation and local deletion to the
   * OAuth connection service.
   */
  async disconnectService(userId: string, serviceName: string): Promise<void> {
    await this.connectionService.disconnect(userId, serviceName);
  }

  /**
   * Lists the services connected by a user, without their tokens.
   *
   * @param userId - Authenticated AREA user identifier.
   */
  async listConnections(userId: string): Promise<ServiceConnectionDto[]> {
    return this.connectionService.listConnections(userId);
  }
}
