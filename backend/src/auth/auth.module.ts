import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { AuthController } from "./auth.controller";
import { AuthService } from "./auth.service";
import { User } from "../users/entities/user.entity";
import { EmailVerificationToken } from "./entities/email-verification-token.entity";
import { EmailVerificationService } from "./email-verification.service";


@Module({
  imports: [
    TypeOrmModule.forFeature([User, EmailVerificationToken,]),
  ],
  controllers: [AuthController],
  providers: [AuthService, EmailVerificationService],
})
export class AuthModule {}
