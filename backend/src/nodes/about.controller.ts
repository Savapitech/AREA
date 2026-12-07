import { Controller, Get, Req } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { AboutDto } from './about.dto';
import { buildAbout } from './about';
import { NodeRegistry } from './node-registry.service';

@ApiTags('catalogue')
@Controller()
export class AboutController {
  constructor(private readonly registry: NodeRegistry) {}

  /** Services, Actions, REActions and conditions the server offers. Public. */
  @Get('about.json')
  @ApiOkResponse({ type: AboutDto })
  about(@Req() request: Request): AboutDto {
    return buildAbout(this.registry.all(), request.ip ?? '', new Date());
  }
}
