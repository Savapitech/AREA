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
import { ApiBearerAuth, ApiOkResponse } from '@nestjs/swagger';
import type { CookieOptions, Request, Response } from 'express';
import { ConfigService } from '@nestjs/config';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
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

/**
 * Exposes generic OAuth 2.0 authorization endpoints.
 */
@Controller('oauth')
export class OauthController {
  constructor(
    private readonly oauthService: OauthService,
    private readonly config: ConfigService,
  ) {}

  private readonly logger = new Logger(OauthController.name);
  /**
   * Lists the OAuth services connected by the authenticated user.
   * Tokens are never returned.
   * Lists every OAuth service the server offers, and whether the user has connected it.
   */
  @Get('connections')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOkResponse({ type: [ServiceConnectionDto] })
  async listConnections(
    @Req() request: AuthenticatedRequest,
  ): Promise<ServiceConnectionDto[]> {
    if (!request.user) {
      throw new UnauthorizedException();
    }
    return this.oauthService.listConnections(request.user.id);
  }

  /**
   * Starts an OAuth authorization request for a registered service.
   * The AREA JWT identifies the user starting the connection.
   *
   * Temporary HttpOnly cookies bind the authorization callback
   * to the browser that initiated the request.
   */
  @Get(':service/connect')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOkResponse({ type: OAuthAuthorizationDto })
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
   * Completes an OAuth connection, then sends the browser
   * back to the services page of the web client.
   */

  @Get(':service/callback')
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
   * Disconnects a delegated OAuth service for the authenticated user.
   *
   * Provider-side revocation is attempted before local token deletion.
   */
  @Delete(':service')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  async disconnect(
    @Param('service') serviceName: string,
    @Req() request: Request,
  ): Promise<{ message: string; service: string }> {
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
