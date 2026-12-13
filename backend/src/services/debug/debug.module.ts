import { Module, OnModuleInit } from '@nestjs/common';
import { NodeRegistry } from '../../nodes/node-registry.service';
import {
  DebugEchoReaction,
  DebugManualAction,
  DebugWaitReaction,
} from './debug.nodes';

/** Node types without a third party, for tests and demonstrations. */
@Module({
  providers: [DebugManualAction, DebugEchoReaction, DebugWaitReaction],
})
export class DebugModule implements OnModuleInit {
  constructor(
    private readonly registry: NodeRegistry,
    private readonly manual: DebugManualAction,
    private readonly echo: DebugEchoReaction,
    private readonly wait: DebugWaitReaction,
  ) {}

  onModuleInit(): void {
    this.registry.register(this.manual);
    this.registry.register(this.echo);
    this.registry.register(this.wait);
  }
}
