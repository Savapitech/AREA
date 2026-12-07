import { Global, Module } from '@nestjs/common';
import { AboutController } from './about.controller';
import { NodeRegistry } from './node-registry.service';

@Global()
@Module({
  controllers: [AboutController],
  providers: [NodeRegistry],
  exports: [NodeRegistry],
})
export class NodesModule {}
