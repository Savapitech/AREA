import { Controller, Get, Post, Req, Res } from "@nestjs/common";
import { toNodeHandler } from "better-auth/node";
import { GoogleAuthService } from "./google-auth.service";
import type { Request, Response } from "express";


@Controller('auth/oidc')
export class GoogleAuthController {
  private readonly handler: ReturnType<typeof toNodeHandler>;

  constructor(googleAuthService: GoogleAuthService) {
    this.handler = toNodeHandler(googleAuthService.auth);
  }

  /**
   * Starts the Google authentication flow.
   *
   * Better Auth writes the OAuth state cookie to the HTTP response.
   */
  @Post('sign-in/social')
  signIn(@Req() request: Request, @Res() response: Response): Promise<void> {
    return this.handler(request, response);
  }

  /**
   * Processes Google's authorization callback.
   *
   * Better Auth validates the OAuth state and writes its temporary session.
   */
  @Get('callback/google')
  callback(@Req() request: Request, @Res() response: Response): Promise<void> {
    return this.handler(request, response);
  }
}
