import { Body, Controller, Get, Post, Query } from "@nestjs/common";
import { AuthService } from "./auth.service";
import { RegisterDto } from "./dto/register.dto";
import { EmailVerificationService } from "./email-verification.service";
import { LoginDto } from "./dto/login.dto";

@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService : AuthService,
    private readonly emailVerificationService : EmailVerificationService,
  ) {}

  @Post('register')
  register(@Body() dto: RegisterDto) {
    return this.authService.register(dto);
  }

  @Post('login')
  login(@Body() dto: LoginDto) {
    return this.authService.login(dto);
  } 

  @Get('verify-email')
  async verifyEmail(@Query('token') token: string) {
    await this.emailVerificationService.verifyEmail(token);

    return {
      message: 'Email verified successfully.',
    };
  }

}
