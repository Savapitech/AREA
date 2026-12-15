import {
  Controller,
  Get,
  Post,
  Req,
  Res,
  HttpCode,
  HttpStatus,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { toNodeHandler } from 'better-auth/node';
import { GoogleAuthService } from './google-auth.service';
import type { Request, Response } from 'express';
import {
  ApiCreatedResponse,
  ApiOkResponse,
  ApiResponse,
  ApiTags,
  ApiBearerAuth,
  ApiNoContentResponse,
} from '@nestjs/swagger';
import { AuthService } from '../auth.service';
import { LoginResponseDto } from '../dto/auth-response.dto';
import { JwtAuthGuard } from '../guards/jwt-auth.guard';
import { ApiErrorResponse } from '../../openapi/api-error-response.decorator';

type GoogleLinkRequest = Request & {
  user?: {
    id: string;
  };
};

@ApiTags('Auth')
@Controller('auth/oidc')
export class GoogleAuthController {
  constructor(
    private readonly googleAuthService: GoogleAuthService,
    private readonly authService: AuthService,
  ) {}

  /**
   * Starts the Google authentication flow.
   *
   * Better Auth writes the OAuth state cookie to the HTTP response.
   */
  @Post('sign-in/social')
  @ApiOkResponse({
    description: 'Returns the Google authorization URL and sets OAuth cookies.',
    schema: {
      type: 'object',
      required: ['url', 'redirect'],
      properties: {
        url: { type: 'string', format: 'uri' },
        redirect: { type: 'boolean' },
      },
    },
  })
  signIn(@Req() request: Request, @Res() response: Response): Promise<void> {
    const handler = toNodeHandler(this.googleAuthService.getAuth());
    return handler(request, response);
  }

  /**
   * Processes Google's authorization callback.
   *
   * Better Auth validates the OAuth state and writes its temporary session.
   */
  @Get('callback/google')
  @ApiResponse({
    status: 302,
    description:
      'Redirects after processing the Google authorization response.',
    headers: {
      Location: {
        description: 'Destination of the authentication redirect.',
        schema: { type: 'string', format: 'uri' },
      },
    },
  })
  callback(@Req() request: Request, @Res() response: Response): Promise<void> {
    const handler = toNodeHandler(this.googleAuthService.getAuth());
    return handler(request, response);
  }

  /**
   * Issues an AREA access token for the authenticated Google identity.
   *
   * @param request - Incoming request containing the Better Auth cookies.
   * @returns AREA access token valid for one hour.
   * @throws UnauthorizedException When the identity or linked account is invalid.
   */
  @Post('complete')
  @ApiCreatedResponse({
    type: LoginResponseDto,
    description: 'The google identity belongs to a verified AREA account.',
  })
  @ApiErrorResponse(
    HttpStatus.UNAUTHORIZED,
    'A verified Google identity and a verified AREA account are required.',
    'Invalid Google identity.',
    'Invalid Credentials',
  )
  @ApiErrorResponse(
    HttpStatus.CONFLICT,
    'Explicit account linking is required or account creation conflicted.',
    'Try again or log in to your existing account.',
  )
  @ApiErrorResponse(
    HttpStatus.SERVICE_UNAVAILABLE,
    'Google authentication is not configured.',
    'Google authentication is not configured.',
  )
  async complete(@Req() request: Request): Promise<LoginResponseDto> {
    const id = await this.googleAuthService.getIdentity(request);
    return this.authService.loginGoogle(id);
  }

  /**
   * Links the verified Google identity to the authenticated AREA account.
   *
   * @param request - Request containing the AREA token and Google cookies.
   * @throws UnauthorizedException When either authentication is invalid.
   * @throws ConflictException When Google belongs to another AREA account.
   */
  @Post('link')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiNoContentResponse({
    description:
      'The Google identity is linked to the authenticated AREA user.',
  })
  @ApiErrorResponse(
    HttpStatus.UNAUTHORIZED,
    'A valid AREA token and a verified Google session are required.',
    'Unauthorized',
    'Invalid Google identity.',
  )
  @ApiErrorResponse(
    HttpStatus.CONFLICT,
    'The Google identity belongs to another AREA account.',
    'This google account is already linked to another account.',
  )
  @ApiErrorResponse(
    HttpStatus.SERVICE_UNAVAILABLE,
    'Google authentication is not configured.',
    'Google authentication is not configured.',
  )
  async link(@Req() request: GoogleLinkRequest): Promise<void> {
    if (!request.user) {
      throw new UnauthorizedException();
    }

    const id = await this.googleAuthService.getIdentity(request);
    await this.authService.linkGoogle(request.user.id, id);
  }
}
