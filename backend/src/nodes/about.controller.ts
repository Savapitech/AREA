import { Controller, Get, Req } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { AboutDto } from './about.dto';
import { buildAbout } from './about';
import { NodeRegistry } from './node-registry.service';

@ApiTags('Catalogue')
@Controller()
export class AboutController {
  constructor(private readonly registry: NodeRegistry) {}

  /**
   * Lists the services, Actions, REActions and conditions the server offers.
   *
   * @remarks
   * Use it to know which `service`, `operation` and `config` a workflow node
   * accepts.
   */
  @Get('about.json')
  @ApiOkResponse({ type: AboutDto, description: 'The catalogue.' })
  about(@Req() request: Request): AboutDto {
    return buildAbout(this.registry.all(), request.ip ?? '', new Date());
  }
}
