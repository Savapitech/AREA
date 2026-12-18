import { randomBytes } from 'crypto';
import { InjectQueue } from '@nestjs/bullmq';
import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Optional,
  Post,
  Query,
  Req,
  Res,
  ServiceUnavailableException,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import type { Queue } from 'bullmq';
import { toNodeHandler } from 'better-auth/node';
import { GoogleAuthService } from './google-auth.service';
import type { Request, Response } from 'express';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { AuthService } from '../auth.service';
import { LoginResponseDto } from '../dto/auth-response.dto';
import { JwtAuthGuard } from '../guards/jwt-auth.guard';
import { ApiErrorResponse } from '../../openapi/api-error-response.decorator';
import { RUNS_QUEUE } from '../../queue/runs-queue';


type GoogleLinkRequest = Request & {
  user?: {
    id: string;
  };
};

const MOBILE_CALLBACK_URI = 'area://auth/google';
const MOBILE_TICKET_TTL_MS = 60_000;
const MOBILE_TICKET_KEY_PREFIX = 'area:oidc:mobile-ticket:';

const CONSUME_TICKET_LUA = `
local val = redis.call("GET", KEYS[1])
if val then
  redis.call("DEL", KEYS[1])
end
return val
`;

interface MobileLoginTicket {
  response: LoginResponseDto;
  expiresAt: number;
}

@ApiTags('Auth')
@Controller('auth/oidc')
export class GoogleAuthController {
  constructor(
    private readonly googleAuthService: GoogleAuthService,
    private readonly authService: AuthService,
    @Optional()
    @InjectQueue(RUNS_QUEUE)
    private readonly runsQueue?: Queue,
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

  private readonly mobileTickets = new Map<string, MobileLoginTicket>();
  private redisTicketCommandRegistered = false;

  private async getRedisClient() {
    if (!this.runsQueue) {
      return null;
    }
    const client = await this.runsQueue.getBackend().client;
    if (!this.redisTicketCommandRegistered) {
      client.defineCommand('areaConsumeMobileTicket', {
        numberOfKeys: 1,
        lua: CONSUME_TICKET_LUA,
      });
      this.redisTicketCommandRegistered = true;
    }
    return client;
  }

  private resolveApiUrl(request: Request): string {
    const configured = process.env.API_URL?.trim();
    if (configured) {
      return configured.replace(/\/+$/, '');
    }
    return `${request.protocol}://${request.get('host')}`.replace(/\/+$/, '');
  }

  private async issueMobileTicket(
    loginResponse: LoginResponseDto,
  ): Promise<string> {
    const ticket = randomBytes(32).toString('base64url');

    const client = await this.getRedisClient();
    if (client) {
      await client.set(
        `${MOBILE_TICKET_KEY_PREFIX}${ticket}`,
        JSON.stringify(loginResponse),
        { PX: MOBILE_TICKET_TTL_MS },
      );
      return ticket;
    }

    const now = Date.now();
    for (const [key, entry] of this.mobileTickets.entries()) {
      if (entry.expiresAt <= now) {
        this.mobileTickets.delete(key);
      }
    }

    this.mobileTickets.set(ticket, {
      response: loginResponse,
      expiresAt: now + MOBILE_TICKET_TTL_MS,
    });
    return ticket;
  }

  /**
   * Starts Google sign-in from a mobile system browser and redirects to Google.
   */
  @Get('mobile/start')
  @ApiResponse({
    status: 302,
    description:
      'Redirects to Google authorization or back to the mobile callback on error.',
    headers: {
      Location: {
        description: 'Destination of the authentication redirect.',
        schema: { type: 'string', format: 'uri' },
      },
    },
  })
  async mobileStart(
    @Req() request: Request,
    @Res() response: Response,
  ): Promise<void> {
    let auth: ReturnType<GoogleAuthService['getAuth']>;
    try {
      auth = this.googleAuthService.getAuth();
    } catch (error) {
      if (error instanceof ServiceUnavailableException) {
        response.redirect(302, `${MOBILE_CALLBACK_URI}?error=unavailable`);
        return;
      }
      throw error;
    }

    const apiUrl = this.resolveApiUrl(request);
    const callbackURL = `${apiUrl}/auth/oidc/mobile/callback`;
    const errorCallbackURL = `${callbackURL}?error=failed`;

    const authResponse = await auth.api.signInSocial({
      body: {
        provider: 'google',
        callbackURL,
        errorCallbackURL,
      },
      asResponse: true,
    });

    const cookies = authResponse.headers.getSetCookie();
    if (cookies.length > 0) {
      response.setHeader('Set-Cookie', cookies);
    }

    const payload = (await authResponse.json()) as { url?: string };
    if (!authResponse.ok || !payload.url) {
      response.redirect(302, `${MOBILE_CALLBACK_URI}?error=failed`);
      return;
    }

    response.redirect(302, payload.url);
  }

  /**
   * Exchanges the Better Auth browser session for a one-time mobile ticket
   * and redirects back to the mobile deep link.
   */
  @Get('mobile/callback')
  @ApiQuery({
    name: 'error',
    required: false,
    description: 'Error code forwarded when Google authentication failed.',
  })
  @ApiResponse({
    status: 302,
    description:
      'Redirects back to the mobile deep link with a one-time ticket or error.',
    headers: {
      Location: {
        description: 'Mobile deep link redirect target.',
        schema: { type: 'string', format: 'uri' },
      },
    },
  })
  async mobileCallback(
    @Req() request: Request,
    @Res() response: Response,
    @Query('error') error?: string,
  ): Promise<void> {
    if (error) {
      response.redirect(
        302,
        `${MOBILE_CALLBACK_URI}?error=${encodeURIComponent(error)}`,
      );
      return;
    }

    try {
      const identity = await this.googleAuthService.getIdentity(request);
      const loginResponse = await this.authService.loginGoogle(identity);
      const ticket = await this.issueMobileTicket(loginResponse);
      response.redirect(
        302,
        `${MOBILE_CALLBACK_URI}?ticket=${encodeURIComponent(ticket)}`,
      );
    } catch (err) {
      let code = 'failed';
      if (err instanceof ConflictException) {
        code = 'conflict';
      } else if (err instanceof ServiceUnavailableException) {
        code = 'unavailable';
      } else if (err instanceof UnauthorizedException) {
        code = 'unauthorized';
      }
      response.redirect(302, `${MOBILE_CALLBACK_URI}?error=${code}`);
    }
  }

  /**
   * Exchanges a single-use mobile login ticket for an AREA access token.
   */
  @Post('mobile/exchange')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({
    type: LoginResponseDto,
    description: 'Issues the AREA access token for the one-time mobile ticket.',
  })
  async exchangeMobileTicket(
    @Body() body: { ticket?: unknown },
  ): Promise<LoginResponseDto> {
    const ticket = typeof body?.ticket === 'string' ? body.ticket.trim() : '';
    if (!ticket) {
      throw new BadRequestException('Ticket is required.');
    }

    const client = await this.getRedisClient();
    if (client) {
      const raw: unknown = await client.runCommand('areaConsumeMobileTicket', [
        `${MOBILE_TICKET_KEY_PREFIX}${ticket}`,
      ]);
      if (typeof raw !== 'string') {
        throw new UnauthorizedException('Invalid or expired login ticket.');
      }
      return JSON.parse(raw) as LoginResponseDto;
    }

    const entry = this.mobileTickets.get(ticket);
    this.mobileTickets.delete(ticket);

    if (!entry || entry.expiresAt <= Date.now()) {
      throw new UnauthorizedException('Invalid or expired login ticket.');
    }

    return entry.response;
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
