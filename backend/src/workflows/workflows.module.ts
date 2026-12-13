import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { User } from '../users/entities/user.entity';
import { Workflow } from './entities/workflow.entity';
import { WorkflowsController } from './workflows.controller';
import { WorkflowsService } from './workflows.service';
import { Node } from './entities/node.entity';
import { Edge } from './entities/edge.entity';
import { WorkflowStructureValidator } from './validators/workflow-structure.validator';
import { WorkflowKeyPathValidator } from './validators/workflow-key-path.validator';
import { WorkflowConfigValidator } from './validators/workflow-config.validator';

/**
 * Provides authenticated workflow management operations.
 */
@Module({
  imports: [AuthModule, TypeOrmModule.forFeature([Workflow, User, Node, Edge])],
  controllers: [WorkflowsController],
  providers: [
    WorkflowsService,
    JwtAuthGuard,
    WorkflowStructureValidator,
    WorkflowKeyPathValidator,
    WorkflowConfigValidator,
  ],
  exports: [WorkflowsService],
})
export class WorkflowsModule {}
