import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { User } from '../../users/entities/user.entity';
import { Repository } from 'typeorm';
import type { Request } from 'express';

type AuthenticatedRequest = Request & {
  user?: {
    id: string;
    email: string;
  };
};

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();

    const [type, token] = request.headers.authorization?.split(' ') ?? [];
    if (type !== 'Bearer' || !token) {
      throw new UnauthorizedException();
    }

    try {
      const payload = await this.jwtService.verifyAsync<{ sub: string }>(
        token,
        { algorithms: ['HS256'] },
      );

      if (!payload.sub || typeof payload.sub !== 'string') {
        throw new UnauthorizedException();
      }

      const user = await this.usersRepository.findOne({
        where: { id: payload.sub },
      });

      if (!user || !user.emailVerifiedAt) {
        throw new UnauthorizedException();
      }

      request.user = {
        id: user.id,
        email: user.email,
      };
      return true;
    } catch {
      throw new UnauthorizedException();
    }
  }
}
