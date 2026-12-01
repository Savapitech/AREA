import { ConflictException, Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { User } from "../users/entities/user.entity";
import { Repository } from "typeorm";
import { RegisterDto } from "./dto/register.dto";
import * as bcrypt from 'bcrypt';
import { EmailVerificationService } from "./email-verification.service";

@Injectable()
export class AuthService {
  constructor(
    @InjectRepository(User)
    private readonly usersRepository : Repository<User>,
    private readonly emailVerificationService : EmailVerificationService,
  ) {}

  async register(dto: RegisterDto) {
    const email = dto.email.trim().toLowerCase();
    const passwordHash = await bcrypt.hash(dto.password, 12);

    try {
      const user = this.usersRepository.create({
        email,
        passwordHash,
        emailVerifiedAt: null,
      });  
      const savedUser = await this.usersRepository.save(user);
      
      await this.emailVerificationService.sendVerificationEmail(savedUser);
      
      return {
        id: savedUser.id,
        email: savedUser.email,
        emailVerifiedAt: false,
      };

    } catch (error : unknown) {
      if (error !== null && typeof error === 'object' && 'driverError' in error &&
        error.driverError !== null && typeof error.driverError === 'object' &&
        'code' in error.driverError && error.driverError.code === '23505'
      ) {
        throw new ConflictException("Email already Registered.");
      }

      throw new Error;
    }
  }
}
