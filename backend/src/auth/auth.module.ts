import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { User } from '../users/entities/user.entity';
import { EmailVerificationToken } from './entities/email-verification-token.entity';
import { EmailVerificationService } from './email-verification.service';
import { JwtModule } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { readJwtSecret } from './jwt-secret';
import { GoogleAuthController } from './google/google-auth.controller';
import { GoogleAuthService } from './google/google-auth.service';
import { ExternalIdentity } from '../users/entities/external-identity.entity';
import { GoogleAuthCleanupService } from './google/google-auth-cleanup.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([User, EmailVerificationToken, ExternalIdentity,]),
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: readJwtSecret(config),
        signOptions: {
          expiresIn: '1h',
          algorithm: 'HS256',
        },
      }),
    }),
  ],
  controllers: [AuthController, GoogleAuthController],
  providers: [
    AuthService,
    EmailVerificationService, 
    JwtAuthGuard, 
    GoogleAuthService,
    GoogleAuthCleanupService
  ],
  exports: [JwtAuthGuard, JwtModule],
})
export class AuthModule {}
