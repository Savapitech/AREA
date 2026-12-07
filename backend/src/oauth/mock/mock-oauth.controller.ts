import { BadRequestException, Controller, Get, NotFoundException, Query, Res, } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Response } from 'express';

const CLIENT_ID = 'area-mock-client';

/**
 * Simulates an OAuth 2.0 authorization server for local testing.
 * This controller must never be enabled in production.
 */
@Controller('oauth/mock-provider')
export class MockOAuthController {
  constructor(
    private readonly config: ConfigService,
  ) {}

  /**
   * Validates an authorization request and redirects to AREA's callback.
   * Authorization codes are temporary and will be validated by
   * the mock token endpoint in a later step.
   */
  @Get('authorize')
  authorize(
    @Query('client_id') clientId: string,
    @Query('redirect_uri') redirectUri: string,
    @Query('response_type') responseType: string,
    @Query('state') state: string,
    @Query('code_challenge') codeChallenge: string,
    @Query('code_challenge_method') challengeMethod: string,
    @Res() response: Response,
  ): void {
    if (this.config.get<string>('NODE_ENV') === 'production' ||
        this.config.get<string>('ENABLE_MOCK_OAUTH') !== 'true' ) {
      throw new NotFoundException();
    }

    const port = this.config.get<string>('PORT') ?? '4242';
    const expectedRedirectUri = `http://localhost:${port}/oauth/mock/callback`;

    if (clientId !== CLIENT_ID || redirectUri !== expectedRedirectUri ||
      responseType !== 'code' || !state || !/^[A-Za-z0-9_-]{43}$/.test(codeChallenge ?? '') ||
      challengeMethod !== 'S256') {
      throw new BadRequestException('Invalid OAuth authorization request');
    }

    const code = 'mock-authorization-code';
    const callbackUrl = new URL(expectedRedirectUri);
    callbackUrl.searchParams.set('code', code);
    callbackUrl.searchParams.set('state', state);

    response.redirect(302, callbackUrl.toString());
  }
}
