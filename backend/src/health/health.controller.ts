import { Controller, Get, Res } from '@nestjs/common';
import {
  ApiOkResponse,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { HealthDto } from './health.dto';
import { HealthService } from './health.service';

@ApiTags('Health')
@Controller('health')
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  /**
   * Checks the server and each of its dependencies.
   *
   * @remarks
   * Reports the database, the queue, the runners, the hooks and the OAuth
   * identity providers one by one, and answers in under a second even when
   * one of them does not answer. No authentication, so a monitoring tool or
   * an orchestrator can call it.
   */
  @Get()
  @ApiOkResponse({
    type: HealthDto,
    description: 'Every required dependency is up, optional ones may be down.',
  })
  @ApiServiceUnavailableResponse({
    type: HealthDto,
    description: 'A required dependency is down, it is named in the checks.',
  })
  async health(
    @Res({ passthrough: true }) response: Response,
  ): Promise<HealthDto> {
    const result = await this.healthService.check();
    if (result.status === 'down') {
      response.status(503);
    }
    return result;
  }
}
