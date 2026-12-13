import { Module } from '@nestjs/common';
import { HooksModule } from '../hooks/hooks.module';
import { OauthModule } from '../oauth/oauth.module';
import { QueueModule } from '../queue/queue.module';
import { HealthController } from './health.controller';
import { HealthService } from './health.service';

@Module({
  imports: [QueueModule, HooksModule, OauthModule],
  controllers: [HealthController],
  providers: [HealthService],
})
export class HealthModule {}
