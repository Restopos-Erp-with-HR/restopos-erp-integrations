import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ConnectorRegistryService } from './connector-registry.service';

@ApiTags('connectors')
@Controller('connectors')
export class ConnectorsController {
  constructor(private readonly registry: ConnectorRegistryService) {}

  @Get()
  @ApiOperation({ summary: 'List registered connectors (empty in Phase 01).' })
  list() {
    return { data: this.registry.list() };
  }

  @Get('health')
  @ApiOperation({ summary: 'Health of all registered connectors.' })
  async health() {
    return { data: await this.registry.healthAll() };
  }
}
