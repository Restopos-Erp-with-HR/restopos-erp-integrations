import { Module } from '@nestjs/common';
import { ConnectorsController } from './connectors.controller';
import { ConnectorRegistryService } from './connector-registry.service';

@Module({
  controllers: [ConnectorsController],
  providers: [ConnectorRegistryService],
  exports: [ConnectorRegistryService],
})
export class ConnectorsModule {}
