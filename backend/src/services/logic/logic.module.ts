import { Module, OnModuleInit } from '@nestjs/common';
import { NodeRegistry } from '../../nodes/node-registry.service';
import { LogicContainsCondition, LogicEqualsCondition } from './logic.nodes';

/** Conditions of the workflows. */
@Module({
  providers: [LogicContainsCondition, LogicEqualsCondition],
})
export class LogicModule implements OnModuleInit {
  constructor(
    private readonly registry: NodeRegistry,
    private readonly contains: LogicContainsCondition,
    private readonly equals: LogicEqualsCondition,
  ) {}

  onModuleInit(): void {
    this.registry.register(this.contains);
    this.registry.register(this.equals);
  }
}
