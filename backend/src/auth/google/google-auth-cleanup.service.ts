import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit, } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

const CLEANUP_INTERVAL_MS = 60 * 60 * 1000;

@Injectable()
export class GoogleAuthCleanupService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(GoogleAuthCleanupService.name);
  private timer?: ReturnType<typeof setInterval>;
  private pending?: Promise<void>;

  constructor(
    @InjectDataSource()
    private readonly dataSource: DataSource,
  ) {}

  onModuleInit(): void {
      this.runCleanup();
      this.timer = setInterval(() => this.runCleanup(), CLEANUP_INTERVAL_MS);
      this.timer.unref();
  }

  async onModuleDestroy(): Promise<void> {
      clearInterval(this.timer);
      await this.pending;
  }

  private runCleanup(): void {
    if (this.pending) {
      return;
    }
    this.pending = this.cleanup().finally(() => {
      this.pending = undefined;
    });
  }

  private async cleanup(): Promise<void> {
    try {
      await this.dataSource.query(
        'DELETE FROM "ba_sessions" WHERE "expiresAt" <= CURRENT_TIMESTAMP',
      );
      await this.dataSource.query(
        'DELETE FROM "ba_verifications" WHERE "expiresAt" <= CURRENT_TIMESTAMP',
      );
    } catch {
      this.logger.warn('Google authentication cleanup failed.');
    }
  }
}
