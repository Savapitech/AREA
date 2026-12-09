import { BadRequestException, Injectable } from '@nestjs/common';
import * as nodemailer from 'nodemailer';
import { Repository } from 'typeorm';
import { EmailVerificationToken } from './entities/email-verification-token.entity';
import { DataSource } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import { createHash, randomBytes } from 'crypto';
import { User } from '../users/entities/user.entity';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';

@Injectable()
export class EmailVerificationService {
  private readonly transporter: nodemailer.Transporter;

  constructor(
    private readonly config: ConfigService,
    @InjectRepository(EmailVerificationToken)
    private readonly tokensRepository: Repository<EmailVerificationToken>,

    @InjectDataSource()
    private readonly dataSource: DataSource,
  ) {
    this.transporter = nodemailer.createTransport({
      host: this.config.getOrThrow<string>('SMTP_HOST'),
      port: Number(this.config.getOrThrow<string>('SMTP_PORT')),
      secure: false,
      connectionTimeout: 10_000,
      socketTimeout: 30_000,
    });
  }

  async sendVerificationEmail(user: User): Promise<void> {
    const token = randomBytes(32).toString('hex');
    const tokenHash = createHash('sha256').update(token).digest('hex');
    const verificationToken = this.tokensRepository.create({
      userId: user.id,
      tokenHash,
      expiresAt: new Date(Date.now() + 30 * 60 * 1000),
    });

    await this.tokensRepository.save(verificationToken);
    const frontendUrl = this.config
      .getOrThrow<string>('FRONTEND_URL')
      .replace(/\/$/, '');
    const verificationUrl = `${frontendUrl}/confirm?token=${token}`;
    await this.transporter.sendMail({
      from: this.config.getOrThrow<string>('SMTP_FROM'),
      to: user.email,
      subject: 'Welcome to Area, confirm your account',
      text: `Welcome to AREA!

Confirm your email address:
${verificationUrl}

This link expires in 30 minutes.`,
    });
  }

  async verifyEmail(token: string): Promise<void> {
    if (!/^[0-9a-f]{64}$/.test(token)) {
      throw new BadRequestException('Invalid or expired token');
    }

    const tokenHash = createHash('sha256').update(token).digest('hex');
    await this.dataSource.transaction(async (manager) => {
      const repository = manager.getRepository(EmailVerificationToken);
      const verificationToken = await repository
        .createQueryBuilder('token')
        .setLock('pessimistic_write')
        .where('token.tokenHash = :tokenHash', { tokenHash })
        .getOne();

      if (
        !verificationToken ||
        verificationToken.expiresAt.getTime() <= Date.now()
      ) {
        throw new BadRequestException('Token invalide ou expiré');
      }

      await manager.update(
        User,
        { id: verificationToken.userId },
        { emailVerifiedAt: new Date() },
      );

      await repository.delete({ userId: verificationToken.userId });
    });
  }
}
