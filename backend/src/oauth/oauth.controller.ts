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

type AuthenticatedRequest = Request & {
  user?: {
    id: string;
    email: string;
  };
};

const OAUTH_COOKIE_LIFETIME = 10 * 60 * 1000;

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
   * Open the returned URL in the same browser: temporary cookies, valid for
   * 10 minutes, bind the callback to the browser that sent this request.
   */
  @Get(':service/connect')
  @ApiServiceParam()
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOkResponse({
    type: OAuthAuthorizationDto,
    description: 'The authorization can start.',
  })
  @ApiJwtUnauthorizedResponse()
  @ApiErrorResponse(
    HttpStatus.NOT_FOUND,
    'The service does not exist or does not use OAuth.',
    "OAuth provider 'unknown' not found",
  )
  async connect(
    @Param('service') serviceName: string,
    @Req() request: AuthenticatedRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<OAuthAuthorizationDto> {
    if (!request.user) {
      throw new UnauthorizedException();
    }

    const result = await this.oauthService.connect(
      request.user.id,
      serviceName,
    );

    const cookieOptions: CookieOptions = {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: `/oauth/${serviceName}/callback`,
      maxAge: OAUTH_COOKIE_LIFETIME,
    };

    response.cookie('area_oauth_state', result.state, cookieOptions);

    if (result.codeVerifier) {
      response.cookie('area_oauth_pkce', result.codeVerifier, cookieOptions);
    } else {
      response.clearCookie('area_oauth_pkce', {
        path: cookieOptions.path,
      });
    }

    return {
      authorizationUrl: result.authorizationUrl,
    };
  }

  /**
   * Completes the connection of a service.
   *
   * @remarks
   * The provider redirects the browser here, do not call this route directly.
   * It needs the cookies set by `GET /oauth/:service/connect`.
   * Completes an OAuth connection, then sends the browser
   * back to the services page of the web client.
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

    const clearCookies = () => {
      response.clearCookie('area_oauth_state', {
        path: cookiePath,
      });

      response.clearCookie('area_oauth_pkce', {
        path: cookiePath,
      });
    };

    const redirect = new URL(
      '/services',
      this.config.getOrThrow<string>('FRONTEND_URL'),
    );

    try {
      if (providerError) {
        throw new BadRequestException('OAuth authorization was rejected');
      }

      if (typeof code !== 'string' || !code || typeof state !== 'string') {
        throw new BadRequestException('Missing OAuth authorization parameters');
      }

      const cookieState = request.cookies?.['area_oauth_state'] as unknown;
      if (!isValidOAuthState(state, cookieState)) {
        throw new BadRequestException('Invalid OAuth browser state');
      }

      const provider = this.oauthService.getProvider(serviceName);
      const codeVerifier = request.cookies?.['area_oauth_pkce'] as unknown;
      if (
        provider.supportsPkce &&
        (typeof codeVerifier !== 'string' ||
          !/^[A-Za-z0-9_-]{43,128}$/.test(codeVerifier))
      ) {
        throw new BadRequestException('Missing or Invalid PKCE verifier');
      }

      const pending = await this.oauthService.consumeState(state, serviceName);

      await this.oauthService.completeConnection(
        pending.userId,
        pending.serviceName,
        code,
        provider.supportsPkce ? (codeVerifier as string) : null,
      );
      redirect.searchParams.set('connected', pending.serviceName);
    } catch {
      this.logger.warn(`OAuth callback failed for "${serviceName}"`);
      redirect.searchParams.set('error', 'oauth');
    } finally {
      clearCookies();
    }
    return { url: redirect.toString() };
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
