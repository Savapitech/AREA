import { Get } from "@nestjs/common";
import { Controller } from '@nestjs/common';

@Controller('health')
export class HealthController {
  
  @Get()
  async health() {
    return "OK";
  }
}
