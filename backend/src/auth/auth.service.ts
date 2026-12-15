import {
  ConflictException,
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { User } from '../users/entities/user.entity';
import { IsNull, QueryFailedError, Repository } from 'typeorm';
import { RegisterDto } from './dto/register.dto';
import * as bcrypt from 'bcrypt';
import { EmailVerificationService } from './email-verification.service';
import { LoginDto } from './dto/login.dto';
import { JwtService } from '@nestjs/jwt';
import { ExternalIdentity } from '../users/entities/external-identity.entity';
import { GoogleIdentity } from './google/google-auth.service';
import { LoginResponseDto } from './dto/auth-response.dto';

const DUMMY_HASH =
  '$2b$12$tVC77fRN1I7cEBSGNe1UU.9uQ0rZsgbbWly5QEKwf2p8CwXs.4HGO';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,
    @InjectRepository(ExternalIdentity)
    private readonly externalIdentityRepository: Repository<ExternalIdentity>,
    private readonly emailVerificationService: EmailVerificationService,
    private readonly jwtService: JwtService,
  ) {}

  async register(dto: RegisterDto) {
    const email = dto.email.trim().toLowerCase();
    const passwordHash = await bcrypt.hash(dto.password, 12);
    let savedUser: User;

    try {
      const user = this.usersRepository.create({
        email,
        passwordHash,
        emailVerifiedAt: null,
      });
      savedUser = await this.usersRepository.save(user);
    } catch (error: unknown) {
      if (
        error !== null &&
        typeof error === 'object' &&
        'driverError' in error &&
        error.driverError !== null &&
        typeof error.driverError === 'object' &&
        'code' in error.driverError &&
        error.driverError.code === '23505'
      ) {
        throw new ConflictException('Email already Registered.');
      }

      throw error;
    }
    try {
      await this.emailVerificationService.sendVerificationEmail(savedUser);
    } catch (error: unknown) {
      this.logger.error(
        `Verification email not sent: ${(error as Error).message}`,
      );
      // Without this email the account can never be verified, and it would
      // keep the address from being registered again.
      await this.usersRepository.delete({
        id: savedUser.id,
        emailVerifiedAt: IsNull(),
      });
      throw new ServiceUnavailableException(
        'The verification email could not be sent, try again later.',
      );
    }
    return {
      id: savedUser.id,
      email: savedUser.email,
      emailVerifiedAt: false,
    };
  }

  async login(dto: LoginDto) {
    const email = dto.email.trim().toLowerCase();

    const user = await this.usersRepository.findOne({ where: { email } });

    const hash = user?.passwordHash ?? DUMMY_HASH;

    const validPassword = await bcrypt.compare(dto.password, hash);

    if (!user || !validPassword || !user.emailVerifiedAt) {
      throw new UnauthorizedException('Invalid Credentials');
    }

    const accessToken = await this.jwtService.signAsync({ sub: user.id });

    return {
      access_token: accessToken,
      token_type: 'Bearer',
      expires_in: 3600,
    };
  }

  /**
   * Logs in or creates an AREA user through a verified Google identity.
   *
   * Resolves concurrent creation attempts using the Google identity.
   *
   * @param identity - Google identity verified by GoogleAuthService.
   * @returns AREA access token valid for one hour.
   * @throws ConflictException When explicit account linking is required.
   * @throws UnauthorizedException When the AREA account is not verified.
   */
  async loginGoogle(identity: GoogleIdentity): Promise<LoginResponseDto> {
    let user: User;

    try {
      user = await this.findOrCreateGoogleUser(identity);
    } catch (error: unknown) {
      if (
        !(error instanceof QueryFailedError) ||
        !('code' in error.driverError) ||
        error.driverError.code !== '23505'
      ) {
        throw error;
      }
      const extIdentity = await this.externalIdentityRepository.findOne({
        where: {
          provider: 'google',
          providerUserId: identity.providerUserId,
        },
        relations: {
          user: true,
        },
      });

      if (!extIdentity) {
        throw new ConflictException(
          'Try again or log in to your existing account.',
        );
      }

      user = extIdentity.user;
    }

    if (!user.emailVerifiedAt) {
      throw new UnauthorizedException('Invalid Credentials');
    }

    const accessToken = await this.jwtService.signAsync({ sub: user.id });

    return {
      access_token: accessToken,
      token_type: 'Bearer',
      expires_in: 3600,
    };
  }

  /**
   * Finds or creates the AREA user associated with a verified Google identity.
   *
   * User creation and identity linking run in the same transaction.
   *
   * @param identity - Google identity verified by GoogleAuthService.
   * @returns The existing or newly created AREA user.
   * @throws ConflictException When the email belongs to an unlinked account.
   */
  private async findOrCreateGoogleUser(
    identity: GoogleIdentity,
  ): Promise<User> {
    return this.usersRepository.manager.transaction(async (manager) => {
      const usersRepository = manager.getRepository(User);
      const identitiesRepository = manager.getRepository(ExternalIdentity);

      const extIdentity = await identitiesRepository.findOne({
        where: {
          provider: 'google',
          providerUserId: identity.providerUserId,
        },
        relations: {
          user: true,
        },
      });

      if (extIdentity) {
        return extIdentity.user;
      }

      const email = identity.email.trim().toLowerCase();
      const existingUser = await usersRepository.findOne({
        where: { email },
      });

      if (existingUser) {
        throw new ConflictException(
          'Connect to your existing Area account to link your Google account.',
        );
      }

      const user = usersRepository.create({
        email,
        passwordHash: null,
        emailVerifiedAt: new Date(),
      });
      const savedUser = await usersRepository.save(user);
      const newId = identitiesRepository.create({
        userId: savedUser.id,
        provider: 'google',
        providerUserId: identity.providerUserId,
      });
      await identitiesRepository.save(newId);
      return savedUser;
    });
  }

  /**
   * Links a verified Google identity to an authenticated AREA user.
   *
   * Repeated requests preserve the existing association.
   *
   * @param userId - AREA user identifier obtained from the validated JWT.
   * @param identity - Google identity verified by GoogleAuthService.
   * @throws UnauthorizedException When the AREA account is not verified.
   * @throws ConflictException When Google is linked to another AREA account.
   */

  async linkGoogle(userId: string, identity: GoogleIdentity): Promise<void> {
    const user = await this.usersRepository.findOne({
      where: { id: userId },
    });

    if (!user || !user.emailVerifiedAt) {
      throw new UnauthorizedException('Invalid Credentials');
    }

    await this.externalIdentityRepository
      .createQueryBuilder()
      .insert()
      .into(ExternalIdentity)
      .values({
        userId: user.id,
        provider: 'google',
        providerUserId: identity.providerUserId,
      })
      .orIgnore()
      .execute();

    const extIdentity = await this.externalIdentityRepository.findOne({
      where: {
        provider: 'google',
        providerUserId: identity.providerUserId,
      },
    });

    if (!extIdentity || extIdentity.userId !== user.id) {
      throw new ConflictException(
        'This google account is already linked to another account.',
      );
    }
  }
}
