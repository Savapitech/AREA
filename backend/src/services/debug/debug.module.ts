import { Module, OnModuleInit } from '@nestjs/common';
import { NodeRegistry } from '../../nodes/node-registry.service';
import { DebugEchoReaction, DebugManualAction } from './debug.nodes';

/** Node types without a third party, for tests and demonstrations. */
@Module({
  providers: [DebugManualAction, DebugEchoReaction],
})
export class DebugModule implements OnModuleInit {
  constructor(
    private readonly registry: NodeRegistry,
    private readonly manual: DebugManualAction,
    private readonly echo: DebugEchoReaction,
  ) {}

  onModuleInit(): void {
    this.registry.register(this.manual);
    this.registry.register(this.echo);
  }
}
