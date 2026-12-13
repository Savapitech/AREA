import {
  Body,
  Controller,
  Get,
  HttpStatus,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AuthService } from './auth.service';
import { RegisterDto } from './dto/register.dto';
import { EmailVerificationService } from './email-verification.service';
import { LoginDto } from './dto/login.dto';
import {
  CurrentUserDto,
  LoginResponseDto,
  RegisterResponseDto,
  VerifyEmailResponseDto,
} from './dto/auth-response.dto';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import {
  ApiErrorResponse,
  ApiJwtUnauthorizedResponse,
} from '../openapi/api-error-response.decorator';
import type { Request } from 'express';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly emailVerificationService: EmailVerificationService,
  ) {}

  /**
   * Creates an account.
   *
   * @remarks
   * Sends an email with a verification link valid for 30 minutes. The account
   * cannot log in until its address is verified.
   */
  @Post('register')
  @ApiCreatedResponse({
    type: RegisterResponseDto,
    description: 'The account is created and the verification email is sent.',
  })
  @ApiErrorResponse(HttpStatus.BAD_REQUEST, 'The request body is invalid.', [
    'email must be an email',
    'password must be longer than or equal to 12 characters',
  ])
  @ApiErrorResponse(
    HttpStatus.CONFLICT,
    'An account already uses this email address.',
    'Email already Registered.',
  )
  @ApiErrorResponse(
    HttpStatus.SERVICE_UNAVAILABLE,
    'The verification email could not be sent, so no account is created.',
    'The verification email could not be sent, try again later.',
  )
  register(@Body() dto: RegisterDto): Promise<RegisterResponseDto> {
    return this.authService.register(dto);
  }

  /**
   * Logs in with an email address and a password.
   *
   * @remarks
   * Returns an access token valid for one hour.
   */
  @Post('login')
  @ApiCreatedResponse({
    type: LoginResponseDto,
    description: 'The credentials are valid.',
  })
  @ApiErrorResponse(HttpStatus.BAD_REQUEST, 'The request body is invalid.', [
    'email must be an email',
    'password should not be empty',
  ])
  @ApiErrorResponse(
    HttpStatus.UNAUTHORIZED,
    'The credentials are wrong or the email address is not verified.',
    'Invalid Credentials',
  )
  login(@Body() dto: LoginDto): Promise<LoginResponseDto> {
    return this.authService.login(dto);
  }

  /**
   * Verifies the email address of an account.
   */
  @Get('verify-email')
  @ApiQuery({
    name: 'token',
    description: 'Token from the verification link: 64 hexadecimal characters.',
    example: '0123456789abcdef'.repeat(4),
  })
  @ApiOkResponse({
    type: VerifyEmailResponseDto,
    description: 'The email address is verified, the account can log in.',
  })
  @ApiErrorResponse(
    HttpStatus.BAD_REQUEST,
    'The token is malformed, unknown, expired or already used.',
    'Invalid or expired token',
    'Token invalide ou expiré',
  )
  async verifyEmail(
    @Query('token') token: string,
  ): Promise<VerifyEmailResponseDto> {
    await this.emailVerificationService.verifyEmail(token);

    return {
      message: 'Email verified successfully.',
    };
  }

  /**
   * Returns the authenticated user.
   */
  @Get('me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOkResponse({
    type: CurrentUserDto,
    description: 'The user the access token belongs to.',
  })
  @ApiJwtUnauthorizedResponse()
  me(
    @Req()
    request: Request & {
      user?: {
        id: string;
        email: string;
      };
    },
  ) {
    return request.user;
  }
}
