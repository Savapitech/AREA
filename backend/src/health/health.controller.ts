import { Get } from '@nestjs/common';
import { Controller } from '@nestjs/common';
import { ApiOkResponse, ApiProduces, ApiTags } from '@nestjs/swagger';

@ApiTags('Health')
@Controller('health')
export class HealthController {
  /**
   * Checks that the server is running.
   */
  @Get()
  @ApiProduces('text/html')
  @ApiOkResponse({
    type: String,
    description: 'The server is running.',
    example: 'OK',
  })
  async health() {
    return 'OK';
  }
}
