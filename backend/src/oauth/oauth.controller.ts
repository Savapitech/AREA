import { Controller, Get, Param, Req, Res, UnauthorizedException, UseGuards, } from '@nestjs/common';

import { ApiBearerAuth } from '@nestjs/swagger';
import type { Request, Response } from 'express';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { OauthService } from './oauth.service';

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
  ) {}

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
  async connect(
    @Param('service') serviceName: string,
    @Req() request: AuthenticatedRequest,
    @Res({passthrough: true}) response: Response,
  ) : Promise<{ authorizationUrl: string}> {
    if (!request.user) {
      throw new UnauthorizedException();
    }

    const result = await this.oauthService.connect(
      request.user.id,
      serviceName,
    );

    const cookieOptions = {
      HttpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax' as const,
      path: `/oauth/${serviceName}/callback`,
      maxAge: OAUTH_COOKIE_LIFETIME,
    };

    response.cookie('area_oauth_state', result.state, cookieOptions,);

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
}
