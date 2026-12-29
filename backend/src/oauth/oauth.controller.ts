import {
  Controller,
  Get,
  Param,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
  BadRequestException,
  Query,
  Delete,
  HttpCode,
  HttpStatus,
  Logger,
  Redirect,
} from '@nestjs/common';
import { isValidOAuthState } from './utils/oauth-state-validation';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiParam,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import type { CookieOptions, Request, Response } from 'express';
import { ConfigService } from '@nestjs/config';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import {
  ApiErrorResponse,
  ApiJwtUnauthorizedResponse,
} from '../openapi/api-error-response.decorator';
import {
  OauthCallbackResponseDto,
  OauthDisconnectResponseDto,
} from './dto/oauth-response.dto';
import { OauthService } from './oauth.service';
import { ServiceConnectionDto } from './dto/service-connection.dto';
import { OAuthAuthorizationDto } from './dto/oauth-authorization.dto';
import type { OAuthClient } from './entities/oauth-state.entity';

type AuthenticatedRequest = Request & {
  user?: {
    id: string;
    email: string;
  };
};

const OAUTH_COOKIE_LIFETIME = 10 * 60 * 1000;
const DEFAULT_MOBILE_OAUTH_REDIRECT_URL = 'area://oauth/callback';
const DISALLOWED_REDIRECT_PROTOCOLS = new Set([
  'javascript:',
  'data:',
  'vbscript:',
  'file:',
]);

const ApiServiceParam = () =>
  ApiParam({
    name: 'service',
    description: 'Name of the OAuth service.',
    example: 'github',
  });

/**
 * Exposes generic OAuth 2.0 authorization endpoints.
 */
@ApiTags('OAuth')
@Controller('oauth')
export class OauthController {
  constructor(
    private readonly oauthService: OauthService,
    private readonly config: ConfigService,
  ) {}

  private readonly logger = new Logger(OauthController.name);

  private parseOAuthClient(clientParam: string | undefined): OAuthClient {
    if (
      clientParam === undefined ||
      clientParam === '' ||
      clientParam === 'web'
    ) {
      return 'web';
    }
    if (clientParam === 'mobile') {
      return 'mobile';
    }
    throw new BadRequestException(
      "Invalid OAuth client: expected 'web' or 'mobile'",
    );
  }

  private setOAuthCookies(
    response: Response,
    serviceName: string,
    state: string,
    codeVerifier: string | null,
    client: OAuthClient,
  ): void {
    const cookieOptions: CookieOptions = {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: `/oauth/${serviceName}/callback`,
      maxAge: OAUTH_COOKIE_LIFETIME,
    };

    response.cookie('area_oauth_state', state, cookieOptions);

    if (codeVerifier) {
      response.cookie('area_oauth_pkce', codeVerifier, cookieOptions);
    } else {
      response.clearCookie('area_oauth_pkce', {
        path: cookieOptions.path,
      });
    }

    if (client === 'mobile') {
      response.cookie('area_oauth_client', 'mobile', cookieOptions);
    }
  }

  private buildClientRedirectUrl(client: OAuthClient): URL {
    if (client === 'mobile') {
      const configured =
        this.config.get<string>('MOBILE_OAUTH_REDIRECT_URL')?.trim() ||
        DEFAULT_MOBILE_OAUTH_REDIRECT_URL;
      try {
        const parsed = new URL(configured);
        if (!DISALLOWED_REDIRECT_PROTOCOLS.has(parsed.protocol)) {
          return parsed;
        }
      } catch {
        this.logger.warn(
          'Invalid MOBILE_OAUTH_REDIRECT_URL; falling back to default deep link',
        );
      }
      return new URL(DEFAULT_MOBILE_OAUTH_REDIRECT_URL);
    }

    return new URL('/services', this.config.getOrThrow<string>('FRONTEND_URL'));
  }

  /**
   * Lists the OAuth services and whether the user has connected them.
   *
   * @remarks
   * Every OAuth service the server offers is listed. Tokens are never returned.
   */
  @Get('connections')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOkResponse({
    type: [ServiceConnectionDto],
    description: 'The OAuth services, connected or not.',
  })
  @ApiJwtUnauthorizedResponse()
  async listConnections(
    @Req() request: AuthenticatedRequest,
  ): Promise<ServiceConnectionDto[]> {
    if (!request.user) {
      throw new UnauthorizedException();
    }
    return this.oauthService.listConnections(request.user.id);
  }

  /**
   * Starts the connection of a service to the authenticated user.
   *
   * @remarks
   * For web clients (`client=web`, the default), open the returned URL in the
   * same browser: temporary cookies, valid for 10 minutes, bind the callback to
   * the browser that sent this request. For mobile clients (`client=mobile`),
   * open the returned `/oauth/:service/start?ticket=...` URL in the system
   * browser so the cookies are set there before redirecting to the provider.
   */
  @Get(':service/connect')
  @ApiServiceParam()
  @ApiQuery({
    name: 'client',
    required: false,
    enum: ['web', 'mobile'],
    description:
      "Client starting the connection ('web' by default, or 'mobile' for system-browser handoff).",
  })
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOkResponse({
    type: OAuthAuthorizationDto,
    description: 'The authorization can start.',
  })
  @ApiJwtUnauthorizedResponse()
  @ApiErrorResponse(
    HttpStatus.BAD_REQUEST,
    'The client parameter is not supported.',
    "Invalid OAuth client: expected 'web' or 'mobile'",
  )
  @ApiErrorResponse(
    HttpStatus.NOT_FOUND,
    'The service does not exist or does not use OAuth.',
    "OAuth provider 'unknown' not found",
  )
  async connect(
    @Param('service') serviceName: string,
    @Req() request: AuthenticatedRequest,
    @Res({ passthrough: true }) response: Response,
    @Query('client') clientParam?: string,
  ): Promise<OAuthAuthorizationDto> {
    if (!request.user) {
      throw new UnauthorizedException();
    }

    const client = this.parseOAuthClient(clientParam);

    if (client === 'mobile') {
      const ticket = await this.oauthService.createMobileStartTicket(
        request.user.id,
        serviceName,
      );
      const apiUrl = this.config
        .getOrThrow<string>('API_URL')
        .replace(/\/+$/, '');
      const startUrl = new URL(
        `${apiUrl}/oauth/${encodeURIComponent(serviceName)}/start`,
      );
      startUrl.searchParams.set('ticket', ticket);

      return {
        authorizationUrl: startUrl.toString(),
      };
    }

    const result = await this.oauthService.connect(
      request.user.id,
      serviceName,
      'web',
    );

    this.setOAuthCookies(
      response,
      result.callbackService ?? serviceName,
      result.state,
      result.codeVerifier,
      'web',
    );

    return {
      authorizationUrl: result.authorizationUrl,
    };
  }

  /**
   * Launches a mobile OAuth connection in the system browser from a single-use ticket.
   *
   * @remarks
   * Consumes the 60-second ticket returned by `GET /oauth/:service/connect?client=mobile`,
   * sets the `HttpOnly` OAuth state and PKCE cookies in the system browser, and
   * redirects to the external provider. On failure, redirects to the mobile deep
   * link with `?error=oauth`.
   */
  @Get(':service/start')
  @ApiServiceParam()
  @ApiQuery({
    name: 'ticket',
    required: false,
    type: String,
    description:
      'Single-use start ticket returned by `GET /oauth/:service/connect?client=mobile`.',
  })
  @ApiOkResponse({
    type: OAuthAuthorizationDto,
    description: 'The system browser is redirected to the OAuth provider.',
  })
  @ApiErrorResponse(
    HttpStatus.BAD_REQUEST,
    'The start ticket is missing, invalid, expired or already used.',
    'Invalid or expired OAuth ticket',
  )
  @ApiErrorResponse(
    HttpStatus.NOT_FOUND,
    'The service does not exist or does not use OAuth.',
    "OAuth provider 'unknown' not found",
  )
  @Redirect()
  async start(
    @Param('service') serviceName: string,
    @Query('ticket') ticket: string | undefined,
    @Res({ passthrough: true }) response: Response,
  ): Promise<{ url: string }> {
    try {
      if (typeof ticket !== 'string' || !ticket) {
        throw new BadRequestException('Invalid or expired OAuth ticket');
      }

      const result = await this.oauthService.startMobileConnection(
        ticket,
        serviceName,
      );

      this.setOAuthCookies(
        response,
        result.callbackService ?? serviceName,
        result.state,
        result.codeVerifier,
        'mobile',
      );

      return { url: result.authorizationUrl };
    } catch {
      this.logger.warn(`Mobile OAuth start failed for "${serviceName}"`);
      const redirect = this.buildClientRedirectUrl('mobile');
      redirect.searchParams.set('error', 'oauth');
      return { url: redirect.toString() };
    }
  }

  /**
   * Completes the connection of a service.
   *
   * @remarks
   * The provider redirects the browser here, do not call this route directly.
   * It needs the cookies set by `GET /oauth/:service/connect` (web) or
   * `GET /oauth/:service/start` (mobile). Completes an OAuth connection, then
   * sends the browser back to the web services page or the mobile deep link.
   */
  @Get(':service/callback')
  @ApiServiceParam()
  @ApiQuery({
    name: 'code',
    required: false,
    type: String,
    description: 'Authorization code, sent when the user accepts.',
  })
  @ApiQuery({
    name: 'state',
    required: false,
    type: String,
    description: 'State generated when the connection started.',
  })
  @ApiQuery({
    name: 'error',
    required: false,
    type: String,
    description: 'Error code, sent when the user or the provider refuses.',
  })
  @ApiOkResponse({
    type: OauthCallbackResponseDto,
    description: 'The service is connected.',
  })
  @ApiErrorResponse(
    HttpStatus.BAD_REQUEST,
    'The authorization was refused, or does not match the one started.',
    'OAuth authorization was rejected',
    'Missing OAuth authorization parameters',
    'Invalid OAuth browser state',
    'Missing or Invalid PKCE verifier',
    'Invalid or expired OAuth state',
  )
  @ApiErrorResponse(
    HttpStatus.NOT_FOUND,
    'The service does not exist or does not use OAuth.',
    "OAuth provider 'unknown' not found",
  )
  @ApiErrorResponse(
    HttpStatus.BAD_GATEWAY,
    'The provider did not return a valid access token.',
    'OAuth token endpoint unavailable',
    'OAuth token exchange failed',
    'Invalid OAuth token response',
    'Missing OAuth access token',
  )
  @Redirect()
  async callback(
    @Param('service') serviceName: string,
    @Query('code') code: string | undefined,
    @Query('state') state: string | undefined,
    @Query('error') providerError: string | undefined,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<{ url: string }> {
    const cookiePath = `/oauth/${serviceName}/callback`;
    const hasClientCookie =
      request.cookies?.['area_oauth_client'] !== undefined;
    let client: OAuthClient =
      request.cookies?.['area_oauth_client'] === 'mobile' ? 'mobile' : 'web';

    const clearCookies = () => {
      response.clearCookie('area_oauth_state', {
        path: cookiePath,
      });

      response.clearCookie('area_oauth_pkce', {
        path: cookiePath,
      });

      if (hasClientCookie) {
        response.clearCookie('area_oauth_client', {
          path: cookiePath,
        });
      }
    };

    try {
      const cookieState = request.cookies?.['area_oauth_state'] as unknown;

      if (providerError) {
        if (
          typeof state === 'string' &&
          isValidOAuthState(state, cookieState)
        ) {
          const cancelled = await this.oauthService.consumeState(
            state,
            serviceName,
          );
          client = cancelled.client;
        }
        throw new BadRequestException('OAuth authorization was rejected');
      }

      if (typeof code !== 'string' || !code || typeof state !== 'string') {
        throw new BadRequestException('Missing OAuth authorization parameters');
      }

      if (!isValidOAuthState(state, cookieState)) {
        throw new BadRequestException('Invalid OAuth browser state');
      }

      const provider = this.oauthService.getProvider(serviceName);
      const codeVerifier = request.cookies?.['area_oauth_pkce'] as unknown;
      let verifiedPkce: string | null = null;
      if (provider.supportsPkce) {
        if (
          typeof codeVerifier !== 'string' ||
          !/^[A-Za-z0-9_-]{43,128}$/.test(codeVerifier)
        ) {
          throw new BadRequestException('Missing or Invalid PKCE verifier');
        }
        verifiedPkce = codeVerifier;
      }

      const pending = await this.oauthService.consumeState(state, serviceName);
      client = pending.client;

      await this.oauthService.completeConnection(
        pending.userId,
        pending.serviceName,
        code,
        verifiedPkce,
      );
      const redirect = this.buildClientRedirectUrl(client);
      redirect.searchParams.set('connected', pending.serviceName);
      return { url: redirect.toString() };
    } catch {
      this.logger.warn(`OAuth callback failed for "${serviceName}"`);
      const redirect = this.buildClientRedirectUrl(client);
      redirect.searchParams.set('error', 'oauth');
      return { url: redirect.toString() };
    } finally {
      clearCookies();
    }
  }

  /**
   * Disconnects a service from the authenticated user.
   *
   * @remarks
   * Deletes the stored tokens, then tries to revoke them at the provider. The
   * service is disconnected even if the provider refuses the revocation.
   */
  @Delete(':service')
  @ApiServiceParam()
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOkResponse({
    type: OauthDisconnectResponseDto,
    description: 'The service is disconnected.',
  })
  @ApiJwtUnauthorizedResponse()
  @ApiErrorResponse(
    HttpStatus.NOT_FOUND,
    'The user has not connected this service.',
    'OAuth service not connected',
  )
  @HttpCode(HttpStatus.OK)
  async disconnect(
    @Param('service') serviceName: string,
    @Req() request: Request,
  ): Promise<OauthDisconnectResponseDto> {
    const user = (
      request as Request & {
        user: { id: string };
      }
    ).user;

    await this.oauthService.disconnectService(user.id, serviceName);

    return {
      message: 'OAuth service disconnected',
      service: serviceName,
    };
  }
}
