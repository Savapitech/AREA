import { Controller, Get, Post, Req, Res } from "@nestjs/common";
import { toNodeHandler } from "better-auth/node";
import { GoogleAuthService } from "./google-auth.service";
import type { Request, Response } from "express";
import {
  ApiCreatedResponse,
  ApiOkResponse,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { AuthService } from "../auth.service";
import { LoginResponseDto } from "../dto/auth-response.dto";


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
    description: 'Redirects after processing the Google authorization response.',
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
  async complete(@Req() request: Request): Promise<LoginResponseDto> {
    const id = await this.googleAuthService.getIdentity(request);
    return this.authService.loginGoogle(id);
  }
}
