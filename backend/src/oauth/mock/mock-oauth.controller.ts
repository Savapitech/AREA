import { BadRequestException, Controller, Get, NotFoundException, Query, Res,
  Body, Post } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Response } from 'express';
import { MockOAuthService } from './mock-oauth.service';
const CLIENT_ID = 'area-mock-client';

/**
 * Simulates an OAuth 2.0 authorization server for local testing.
 * This controller must never be enabled in production.
 */
@Controller('oauth/mock-provider')
export class MockOAuthController {
  constructor(
    private readonly config: ConfigService,
    private readonly mockOAuthService: MockOAuthService,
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

    const code = this.mockOAuthService.issueCode(
      clientId,
      redirectUri,
      codeChallenge,
    );
    const callbackUrl = new URL(expectedRedirectUri);
    callbackUrl.searchParams.set('code', code);
    callbackUrl.searchParams.set('state', state);

    response.redirect(302, callbackUrl.toString());
  }

  /**
   * Exchanges a mock authorization code for OAuth tokens.
   *
   * Validates the PKCE verifier against the challenge supplied during
   * authorization. This endpoint is only enabled for local testing.
   */
  @Post('token')
  exchangeToken(
    @Body('grant_type') grantType: string,
    @Body('code') code: string,
    @Body('client_id') clientId: string,
    @Body('redirect_uri') redirectUri: string,
    @Body('code_verifier') codeVerifier: string,
  ) {
    if (this.config.get<string>('NODE_ENV') === 'production' ||
       this.config.get<string>('ENABLE_MOCK_OAUTH') !== 'true') {
      throw new NotFoundException();
    }

    if (grantType !== 'authorization_code' || typeof code !== 'string' ||
        typeof clientId !== 'string' || clientId !== 'area-mock-client' ||
        typeof redirectUri !== 'string' || typeof codeVerifier !== 'string') {
      throw new BadRequestException('Invalid token request');
    }

    return this.mockOAuthService.exchangeCode(code, clientId, redirectUri, codeVerifier); 
  }
}
