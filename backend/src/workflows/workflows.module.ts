import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { User } from '../users/entities/user.entity';
import { Workflow } from './entities/workflow.entity';
import { WorkflowsController } from './workflows.controller';
import { WorkflowsService } from './workflows.service';

/**
 * Provides authenticated workflow management operations.
 */
@Module({
  imports: [
    AuthModule,
    TypeOrmModule.forFeature([
      Workflow,
      User,
    ]),
  ],
  controllers: [WorkflowsController,],
  providers: [
    WorkflowsService,
    JwtAuthGuard,
  ],
  exports: [
    WorkflowsService,
  ],
})
export class WorkflowsModule {}
